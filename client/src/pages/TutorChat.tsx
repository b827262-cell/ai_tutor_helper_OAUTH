import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { flushSync } from 'react-dom';
import { useParams, useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { compressImage } from "@/lib/compressImage";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  ArrowLeft, ArrowRight, Send, Loader2, BookOpen, FileText, User, Bot,
  Camera, ImagePlus, X, Clipboard, PanelLeftOpen, PanelLeftClose, ClipboardPaste,
  Search, FolderPlus, Folder, FolderOpen, Tag, Plus, Trash2,
  Pencil, Check, ChevronRight, MessageSquare, Scan, BookMarked,
  ClipboardList, ListChecks, ChevronDown, ChevronUp, BookmarkPlus, Bookmark,
  ExternalLink, CheckSquare, Square, Eraser, ImageIcon,
  NotebookPen, Highlighter, AlertTriangle, Calendar, Sparkles,
  GraduationCap, PlayCircle, Lock, Unlock, ChevronLeft,
  Video, Brain, Upload, ZoomIn, ZoomOut, Zap, ShoppingCart, Undo2, Hand, PenLine,
  HelpCircle, MessageCircleQuestion, Bell, Circle, StickyNote, MousePointer2,
} from "lucide-react";
import { Streamdown } from "streamdown";
import { useIsTouchDevice } from "@/hooks/useMobile";
import { toast } from "sonner";
import ImageEditorModal from "@/components/ImageEditorModal";
import { VideoCourseEmbedded } from "@/pages/VideoCourse";
import { CalendarTab } from "@/pages/CalendarTab";
import PdfViewer, { HighlightMark } from "@/components/PdfViewer";
import { SmartSolveTab } from "@/components/SmartSolveTab";
import DrawingCanvas from "@/components/DrawingCanvas";
import { useFloatingNotepad } from "@/contexts/FloatingNotepadContext";
import { cleanMarkdown, cleanMarkdownOption } from "../../../shared/cleanMarkdown";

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
  followUpQuestions?: string[]; // AI 回答後的進一步思考問題
  isStreaming?: boolean; // 是否正在流式輸出中
  isDetailDone?: boolean; // 是否已點擊詳細解析（點後隱藏按鈕）
  quizData?: {
    questions: Array<{
      id: number;
      sessionId: number | null;
      questionText: string;
      optionA: string | null;
      optionB: string | null;
      optionC: string | null;
      optionD: string | null;
      correctAnswer: string | null;
      explanation: string | null;
      pdfPage: number | null;
      sourceTag: string | null;
      sourceYear: number | null;
      sourceSchool: string | null;
      questionType: string | null;
      sortOrder: number | null;
    }>;
    totalCount: number;         // 符合條件的總題數
    pendingLimit?: boolean;       // true = 等待使用者選擇出題數量
    pendingSolveBookSelection?: boolean;  // true = 等待使用者選擇解題書
    solveBooks?: Array<{ solveBookId: number; title: string; year: number | null }>;  // 可選解題書清單
    sessionTitle: string | null;
    solveBookId: number | null;
    sessionId: number | null;
    matchMethod: string | null;
    solveBookTitle: string | null;
    keywordSearch?: boolean;  // true = 由關鍵字搜尋觸發
    searchKeywords?: string[];  // 搜尋用的關鍵字
    examPoints?: Array<{ title: string; description: string }>;  // 找不到考題時 AI 生成的可能考點
    searchMode?: 'page' | 'chapter';  // 搜尋模式
  }; // 「這頁有考題嗎？」的考題資料
}

// 影片時間格式化（支援超過 60 分鐘顯示小時）
function formatVideoTime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}小時${m}分${s}秒`;
  }
  return `${m}分${s}秒`;
}

// 影片時間格式化（冒號格式，如 1:33:31）
function formatVideoTimeColon(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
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
                  {source.options.map((opt, optIdx) => {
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
                      <button key={`src-opt-${optIdx}`} className={btnClass}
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

// ─── 互動式考題卡片（「這頁有考題嗎？」功能） ────────────────────────────────────
// 包裝器：管理多題的上下題導航
function QuizCardGroup({ questions, solveBookId, solveBookTitle, sessionTitle, matchMethod, bookId, chapterId, onViewInSolveTab }: {
  questions: NonNullable<Message['quizData']>['questions'];
  solveBookId?: number | null;
  solveBookTitle?: string | null;
  sessionTitle?: string | null;
  matchMethod?: string | null;
  bookId?: number;
  chapterId?: number;
  onViewInSolveTab?: (sessionId: number, solveBookId: number, questionId: number) => void;
}) {
  const [currentIndex, setCurrentIndex] = React.useState(0);
  const quiz = questions[currentIndex];
  if (!quiz) return null;
  return (
    <div className="w-full">
      {/* 標頭：來源資訊 */}
      <div className="text-xs text-muted-foreground px-1 mb-2 flex flex-wrap items-center gap-1">
        <span>📚 共 {questions.length} 道相關考題</span>
        {sessionTitle && <span>（{sessionTitle}）</span>}
        {matchMethod === 'keyword' && <span className="text-amber-500">• 關鍵字比對</span>}
        {matchMethod === 'chapter_title' && <span className="text-emerald-500">• 章節比對</span>}
        {solveBookTitle && <span className="text-blue-500">• 來自「{solveBookTitle}」</span>}
      </div>
      <QuizCard
        quiz={quiz}
        solveBookId={solveBookId}
        solveBookTitle={solveBookTitle}
        currentIndex={currentIndex}
        total={questions.length}
        onPrev={() => setCurrentIndex(i => Math.max(0, i - 1))}
        onNext={() => setCurrentIndex(i => Math.min(questions.length - 1, i + 1))}
        bookId={bookId}
        chapterId={chapterId}
        onViewInSolveTab={onViewInSolveTab}
      />
    </div>
  );
}

function QuizCard({ quiz, solveBookId, solveBookTitle, currentIndex, total, onPrev, onNext, bookId, chapterId, onViewInSolveTab }: {
  quiz: NonNullable<Message['quizData']>['questions'][number];
  solveBookId?: number | null;
  solveBookTitle?: string | null;
  currentIndex: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
  bookId?: number;
  chapterId?: number;
  onViewInSolveTab?: (sessionId: number, solveBookId: number, questionId: number) => void;
}) {
  const [selectedAnswer, setSelectedAnswer] = React.useState<string | null>(null);
  const [showAnswer, setShowAnswer] = React.useState(false);
  const [isSaved, setIsSaved] = React.useState(false);
  const [aiExplanation, setAiExplanation] = React.useState<string | null>(null);
  const [isExplaining, setIsExplaining] = React.useState(false);
  const utils = trpc.useUtils();
  const saveNoteMutation = trpc.savedNotes.save.useMutation({
    onSuccess: () => { setIsSaved(true); toast.success('已收藏到智能筆記！'); },
    onError: () => toast.error('收藏失敗，請稍後再試'),
  });
  const solveQuestionMutation = trpc.smartSolveStudent.solveQuestion.useMutation({
    onSuccess: (data) => { setAiExplanation(data.explanation); setIsExplaining(false); },
    onError: () => { setIsExplaining(false); toast.error('智能詳解失敗，請稍後再試'); },
  });

  // 切換題目時重置狀態
  React.useEffect(() => {
    setSelectedAnswer(null);
    setShowAnswer(false);
    setIsSaved(false);
    setAiExplanation(null);
    setIsExplaining(false);
  }, [quiz.id]);

  // 組合出處標籤（如「114年特考」、「113年東吴會計所」）
  const sourceLabel = (() => {
    if (quiz.sourceTag) return quiz.sourceTag;
    const parts: string[] = [];
    if (quiz.sourceYear) parts.push(String(quiz.sourceYear) + '年');
    if (quiz.sourceSchool) parts.push(quiz.sourceSchool);
    return parts.length > 0 ? parts.join('') : null;
  })();

  const hasAnswered = showAnswer;
  const isCorrect = selectedAnswer === quiz.correctAnswer;

  const handleViewInSolveBook = () => {
    if (solveBookId && quiz.sessionId && onViewInSolveTab) {
      // 切換到同頁面的智能題庫 tab，並傳入 questionId 直接跳到那道題
      onViewInSolveTab(quiz.sessionId, solveBookId, quiz.id);
    } else if (solveBookId && quiz.pdfPage) {
      // fallback：跳轉到獨立頁面
      const sessionParam = quiz.sessionId ? `&sessionId=${quiz.sessionId}` : '';
      window.location.href = `/smart-solve?bookId=${solveBookId}${sessionParam}&page=${quiz.pdfPage}`;
    }
  };

  return (
    <div className="border border-border rounded-xl p-4 bg-card text-sm space-y-3">
      {/* 題號 + 出處標籤 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">第 {currentIndex + 1} 題 / 共 {total} 題</span>
          {sourceLabel && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-700 border border-amber-200">
              {sourceLabel}
            </span>
          )}
        </div>
        {hasAnswered && (
          isCorrect
            ? <span className="flex items-center gap-1 text-green-600 text-xs font-medium">✅ 正確</span>
            : <span className="flex items-center gap-1 text-red-500 text-xs font-medium">❌ 錯誤</span>
        )}
      </div>

      {/* 題目文字 */}
      <div className="text-sm leading-relaxed whitespace-pre-wrap bg-muted/20 rounded-lg p-3">
        {quiz.questionText}
      </div>

      {/* 選項 */}
      <div className="space-y-2">
        {(['A', 'B', 'C', 'D'] as const).map(opt => {
          const optText = quiz[`option${opt}` as 'optionA' | 'optionB' | 'optionC' | 'optionD'];
          if (!optText) return null;
          const isSelected = selectedAnswer === opt;
          const isCorrectOpt = quiz.correctAnswer?.toUpperCase() === opt;
          let optClass = 'border rounded-lg p-3 text-sm cursor-pointer transition-all w-full text-left ';
          if (hasAnswered) {
            if (isCorrectOpt) optClass += 'border-green-500 bg-green-50 text-green-800 font-medium';
            else if (isSelected && !isCorrectOpt) optClass += 'border-red-400 bg-red-50 text-red-800';
            else optClass += 'border-border text-muted-foreground';
          } else if (isSelected) {
            optClass += 'border-primary bg-primary/10';
          } else {
            optClass += 'border-border hover:border-primary/50 hover:bg-muted/30';
          }
          return (
            <button
              key={opt}
              className={optClass}
              onClick={() => !hasAnswered && setSelectedAnswer(opt)}
              disabled={hasAnswered}
            >
              <span className="font-medium mr-2">{opt}.</span>{optText}
              {hasAnswered && isCorrectOpt && <span className="ml-2 text-green-600">✔</span>}
              {hasAnswered && isSelected && !isCorrectOpt && <span className="ml-2 text-red-500">✖</span>}
            </button>
          );
        })}
      </div>

      {/* 確認答案按鈕（未作答時顯示） */}
      {!hasAnswered && selectedAnswer && (
        <button
          onClick={() => setShowAnswer(true)}
          className="w-full py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90"
        >
          確認答案
        </button>
      )}

      {/* 解析區域 */}
      {hasAnswered && quiz.explanation && (
        <div className="bg-blue-50 border border-blue-100 rounded-lg p-3">
          <p className="text-xs font-semibold text-blue-700 mb-1">解析</p>
          <p className="text-sm text-blue-800 whitespace-pre-wrap">{quiz.explanation}</p>
        </div>
      )}

      {/* 收藏筆記 + 智能詳解 按鈕 */}
      {hasAnswered && (
        <div className="flex gap-2">
          <button
            className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
              isSaved
                ? 'border-amber-300 text-amber-400 bg-amber-50 cursor-default'
                : 'border-amber-400 text-amber-600 hover:bg-amber-50'
            }`}
            disabled={isSaved || saveNoteMutation.isPending}
            onClick={() => {
              if (isSaved) return;
              const optionsText = ['A','B','C','D'].map(o => {
                const t = quiz[`option${o}` as 'optionA'|'optionB'|'optionC'|'optionD'];
                return t ? `${o}. ${t}` : null;
              }).filter(Boolean).join('\n');
              const noteContent = [
                quiz.questionText,
                optionsText ? `\n\n${optionsText}` : '',
                quiz.correctAnswer ? `\n\n答案：${quiz.correctAnswer}` : '',
                quiz.explanation ? `\n\n解析：${quiz.explanation}` : '',
              ].join('');
              saveNoteMutation.mutate({
                bookId: bookId ?? 0,
                chapterId: chapterId ?? null,
                title: quiz.questionText.slice(0, 30),
                content: noteContent,
                folderName: '考題筆記',
              });
            }}
          >
            {isSaved ? '✓ 已收藏' : '🔖 收藏筆記'}
          </button>
          <button
            className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
              isExplaining
                ? 'border-blue-200 text-blue-300 cursor-wait'
                : 'border-blue-400 text-blue-600 hover:bg-blue-50'
            }`}
            disabled={isExplaining || solveQuestionMutation.isPending}
            onClick={() => {
              if (aiExplanation || isExplaining) return;
              setIsExplaining(true);
              const options = ['A','B','C','D'].map(o => ({
                label: o,
                text: quiz[`option${o}` as 'optionA'|'optionB'|'optionC'|'optionD'] ?? '',
              })).filter(o => o.text);
              solveQuestionMutation.mutate({
                questionId: quiz.id,
                questionText: quiz.questionText,
                options,
                correctAnswer: quiz.correctAnswer ?? undefined,
                explanation: quiz.explanation ?? undefined,
                bookTitle: solveBookTitle ?? undefined,
              });
            }}
          >
            {isExplaining ? '處理中…' : '✨ 智能詳解'}
          </button>
        </div>
      )}

      {/* AI 詳解區域 */}
      {aiExplanation && (
        <div className="bg-purple-50 border border-purple-100 rounded-lg p-3">
          <p className="text-xs font-semibold text-purple-700 mb-1">✨ AI 詳解</p>
          <p className="text-sm text-purple-800 whitespace-pre-wrap">{aiExplanation}</p>
        </div>
      )}

      {/* 在解題書中查看 - 僅顯示文字，不可點擊 */}
      {quiz.pdfPage && solveBookId && (
        <div className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs text-muted-foreground">
          <ExternalLink className="w-3 h-3" />
          在解題書中查看（第 {quiz.pdfPage} 頁）
        </div>
      )}

      {/* 上一題 / 下一題 */}
      <div className="flex gap-2 pt-1">
        <button
          onClick={onPrev}
          disabled={currentIndex === 0}
          className="flex-1 flex items-center justify-center gap-1 py-2 rounded-lg text-sm border border-border hover:bg-muted/30 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          ‹ 上一題
        </button>
        <button
          onClick={onNext}
          disabled={currentIndex === total - 1}
          className="flex-1 flex items-center justify-center gap-1 py-2 rounded-lg text-sm border border-border hover:bg-muted/30 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          下一題 ›
        </button>
      </div>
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

function MessageBubble({ message, onFollowUp, bookId, question, subjectName, onDetailAsk, onMarkDetailDone }: { message: Message; onFollowUp?: (q: string) => void; bookId?: number; question?: string; subjectName?: string; onDetailAsk?: (q: string) => void; onMarkDetailDone?: () => void }) {
  const isUser = message.role === "user";
  const [saved, setSaved] = React.useState(false);
  const utils = trpc.useUtils();
  const saveMutation = trpc.savedNotes.save.useMutation({
    onSuccess: () => { setSaved(true); toast.success("已收藏到學習筆記本！"); utils.savedNotes.list.invalidate(); utils.savedNotes.totalCount.invalidate(); },
    onError: () => toast.error("收藏失敗，請稍後再試"),
  });
  return (
    <div className={`flex gap-3 w-full ${isUser ? "flex-row-reverse" : "flex-row"}`}>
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
        <div className={`rounded-2xl px-4 py-3 leading-relaxed ${isUser ? "bg-primary text-primary-foreground rounded-tr-sm" : "bg-card border border-border rounded-tl-sm"}`}>
          {isUser ? (
            <p className="whitespace-pre-wrap">{message.content}</p>
          ) : (
            <div className="prose prose-sm max-w-none dark:prose-invert leading-relaxed">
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
        {!isUser && bookId && (
          <div className="flex items-center gap-2 px-1 flex-wrap">
            <button
              onClick={() => {
                if (saved || saveMutation.isPending) return;
                saveMutation.mutate({
                  bookId: bookId,
                  question: question,
                  content: message.content,
                  subjectName: subjectName,
                  folderName: '智能問答',
                });
              }}
              className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-medium transition-all shadow-sm ${
                saved
                  ? "bg-amber-100 text-amber-700 border border-amber-300 cursor-default"
                  : "bg-primary text-primary-foreground hover:bg-primary/90 border border-primary/80"
              }`}
              disabled={saveMutation.isPending || saved}
            >
              {saveMutation.isPending
                ? <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                : saved
                  ? <Bookmark className="w-3.5 h-3.5 fill-amber-600 text-amber-600" />
                  : <BookmarkPlus className="w-3.5 h-3.5" />
              }
              {saved ? "已收藏筆記" : "收藏筆記"}
            </button>
            {question && onDetailAsk && !message.isDetailDone && (
              <button
                onClick={() => { onDetailAsk(question); onMarkDetailDone?.(); }}
                className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-medium transition-all shadow-sm bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:text-emerald-400 dark:border-emerald-800"
              >
                <span className="text-sm">📚</span>
                詳細解析
              </button>
            )}
          </div>
        )}
        {!isUser && message.followUpQuestions && message.followUpQuestions.length > 0 && onFollowUp && (
          <div className="flex flex-col gap-1.5 px-1 w-full">
            <span className="text-xs text-muted-foreground">你可以進一步思考：</span>
            <div className="flex flex-wrap gap-2">
              {message.followUpQuestions.map((q, i) => (
                <button
                  key={i}
                  onClick={() => onFollowUp(q)}
                  className="text-xs px-3 py-1.5 rounded-full border border-primary/30 text-primary bg-primary/5 hover:bg-primary/15 hover:border-primary/60 transition-colors text-left leading-snug"
                >
                  {q}
                </button>
              ))}
            </div>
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
  const [batchMode, setBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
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
  const batchDeleteMutation = trpc.tutorChat.batchDeleteSessions.useMutation({
    onSuccess: () => {
      utils.tutorChat.getSessions.invalidate();
      setSelectedIds(new Set());
      setBatchMode(false);
      toast.success("已刪除選取的對話");
    },
  });
  const clearAllMutation = trpc.tutorChat.clearAllSessions.useMutation({
    onSuccess: () => {
      utils.tutorChat.getSessions.invalidate();
      toast.success("已清空全部對話");
    },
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
            {!batchMode ? (
              <>
                <Button size="sm" variant="ghost" className="h-8 px-2 text-xs gap-1" onClick={onNewChat}>
                  <Plus className="w-3.5 h-3.5" /> 新對話
                </Button>
                <Button
                  size="icon" variant="ghost" className="h-8 w-8"
                  title="批次刪除"
                  onClick={() => { setBatchMode(true); setSelectedIds(new Set()); }}
                >
                  <CheckSquare className="w-4 h-4" />
                </Button>
                <Button
                  size="icon" variant="ghost" className="h-8 w-8 text-destructive hover:text-destructive"
                  title="一鍵清空全部對話"
                  onClick={() => {
                    if (sessions.length === 0) { toast.info("沒有對話可清空"); return; }
                    if (confirm(`確定要清空全部 ${sessions.length} 個對話？（後台仍可查看）`)) {
                      clearAllMutation.mutate({ bookId });
                    }
                  }}
                >
                  <Eraser className="w-4 h-4" />
                </Button>
              </>
            ) : (
              <>
                <Button
                  size="sm" variant="ghost" className="h-8 px-2 text-xs gap-1"
                  onClick={() => setSelectedIds(new Set(sessions.map(s => s.id)))}
                >
                  全選
                </Button>
                <Button
                  size="sm" variant="destructive" className="h-8 px-2 text-xs gap-1"
                  disabled={selectedIds.size === 0 || batchDeleteMutation.isPending}
                  onClick={() => {
                    if (selectedIds.size === 0) return;
                    if (confirm(`確定刪除選取的 ${selectedIds.size} 個對話？`)) {
                      batchDeleteMutation.mutate({ sessionIds: Array.from(selectedIds) });
                    }
                  }}
                >
                  <Trash2 className="w-3.5 h-3.5" /> 刪除({selectedIds.size})
                </Button>
                <Button
                  size="sm" variant="ghost" className="h-8 px-2 text-xs"
                  onClick={() => { setBatchMode(false); setSelectedIds(new Set()); }}
                >
                  取消
                </Button>
              </>
            )}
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
                {batchMode ? (
                  // 批次模式：顯示 checkbox
                  <button
                    className={`w-full text-left px-3 py-2.5 rounded-lg text-xs transition-colors flex items-center gap-2 ${
                      selectedIds.has(s.id) ? "bg-primary/10 text-primary" : "hover:bg-muted text-foreground"
                    }`}
                    onClick={() => {
                      setSelectedIds(prev => {
                        const next = new Set(prev);
                        if (next.has(s.id)) next.delete(s.id); else next.add(s.id);
                        return next;
                      });
                    }}
                  >
                    {selectedIds.has(s.id)
                      ? <CheckSquare className="w-4 h-4 flex-shrink-0 text-primary" />
                      : <Square className="w-4 h-4 flex-shrink-0 text-muted-foreground" />
                    }
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{s.title ?? "新對話"}</p>
                      <p className="text-muted-foreground mt-0.5">{new Date(s.createdAt).toLocaleDateString("zh-TW")}</p>
                    </div>
                  </button>
                ) : (
                  // 正常模式
                  <>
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
                  </>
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
    <div className="fixed inset-0 z-40 bg-black/60 flex items-end sm:items-center justify-center p-3 sm:p-4">
      <div className="bg-background rounded-2xl shadow-2xl w-full max-w-lg flex flex-col gap-3 p-4" style={{ maxHeight: '90vh', overflow: 'hidden' }}>
        <div className="flex items-center gap-2">
          <Scan className="w-5 h-5 text-primary" />
          <h3 className="font-semibold text-sm">確認圖片內容</h3>
          <span className="text-xs text-muted-foreground ml-auto">確認後送出給 AI</span>
        </div>
        {/* 圖片預覽 */}
        <img src={imageBase64} alt="上傳圖片" className="w-full max-h-40 object-contain rounded-xl border border-border bg-muted" />
        {/* OCR 文字 */}
        <div className="flex flex-col" style={{ minHeight: 0 }}>
          <label className="text-xs text-muted-foreground mb-1.5 block flex-shrink-0">
            {isOcring ? "正在辨識圖片文字..." : "辨識結果（可修改後送出）"}
          </label>
          {isOcring ? (
            <div className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" /> 辨識中...
            </div>
          ) : (
            <Textarea
              className="text-sm resize-none overflow-y-auto"
              style={{ minHeight: '80px', maxHeight: '40vh' }}
              value={ocrText}
              onChange={(e) => setOcrText(e.target.value)}
              placeholder="請輸入您的問題..."
              autoFocus
            />
          )}
        </div>
        <div className="flex gap-2 justify-end flex-shrink-0">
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

// ─── 知識點 Tab ────────────────────────────────────────────────────────────────────────────────
function LessonPointsTab({ bookId, subjectName, onAskAI }: { bookId: number; subjectName?: string; onAskAI: (q: string) => void }) {
  const { data: groups, isLoading } = trpc.tutorChat.getLessonPointsByBook.useQuery(
    { bookId },
    { enabled: !!bookId, staleTime: 5 * 60 * 1000 }
  );
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [openChapters, setOpenChapters] = useState<Record<string, boolean>>({});
  const [searchKeyword, setSearchKeyword] = useState('');
  const [fontSize, setFontSize] = useState(14); // px
  const saveMutation = trpc.savedNotes.save.useMutation();
  const [savedIds, setSavedIds] = useState<Set<number>>(new Set());

  // 推薦知識點：從所有知識點中隨機抽 4 則
  const allPoints = useMemo(() => groups?.flatMap(g => g.points) ?? [], [groups]);
  const [recommended] = useState<number[]>(() => {
    // 在元件初始化時隨機選 4 個 index，等資料載入後再取
    return [];
  });
  const recommendedPoints = useMemo(() => {
    if (allPoints.length === 0) return [];
    const shuffled = [...allPoints].sort(() => Math.random() - 0.5);
    return shuffled.slice(0, 4);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups]); // 只在 groups 載入時計算一次

  // 搜尋篩選
  const filteredGroups = useMemo(() => {
    if (!groups) return [];
    if (!searchKeyword.trim()) return groups;
    const kw = searchKeyword.trim().toLowerCase();
    return groups.map(g => ({
      ...g,
      points: g.points.filter(p =>
        p.question.toLowerCase().includes(kw) ||
        (p.explanation ?? '').toLowerCase().includes(kw)
      ),
    })).filter(g => g.points.length > 0);
  }, [groups, searchKeyword]);

  const toggleChapter = (key: string) =>
    setOpenChapters(prev => ({ ...prev, [key]: !prev[key] }));

  const handleSave = (lp: { id: number; question: string; explanation?: string | null; hint?: string | null }) => {
    const content = [lp.explanation, lp.hint ? `💡 ${lp.hint}` : ''].filter(Boolean).join('\n\n');
    saveMutation.mutate(
      { bookId, question: lp.question, content, subjectName, folderName: '智能知識' },
      { onSuccess: () => setSavedIds(prev => new Set([...prev, lp.id])) }
    );
  };

  if (isLoading) {
    return (
      <div className="p-4 space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-10 rounded-lg bg-muted animate-pulse" />
        ))}
      </div>
    );
  }

  if (!groups || groups.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-muted-foreground">
        <BookOpen className="w-10 h-10 mb-3 opacity-30" />
        <p className="text-sm">目前尚未生成知識點</p>
      </div>
    );
  }

  const totalCount = groups.reduce((s, g) => s + g.points.length, 0);

  return (
    <div className="max-w-2xl mx-auto px-4 py-4 space-y-3" style={{ fontSize: `${fontSize}px` }}>
      {/* 工具列：搜尋 + 字體大小 */}
      <div className="flex items-center gap-2">
        <div className="flex-1 relative">
          <input
            type="text"
            value={searchKeyword}
            onChange={e => setSearchKeyword(e.target.value)}
            placeholder="搜尋知識點關鍵字..."
            className="w-full pl-8 pr-3 py-1.5 text-sm border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">🔍</span>
        </div>

      </div>

      {/* 推薦知識點（僅無搜尋時顯示） */}
      {!searchKeyword && recommendedPoints.length > 0 && (
        <div className="bg-primary/5 border border-primary/15 rounded-xl p-3 space-y-1">
          <p className="text-xs font-medium text-primary mb-2">✨ 推薦知識點</p>
          {recommendedPoints.map(lp => (
            <div key={lp.id} className="border-b border-border/40 last:border-0 pb-1 last:pb-0">
              <button
                className="w-full text-left text-sm text-foreground hover:text-primary py-1.5 flex items-start justify-between gap-2"
                onClick={() => setExpandedId(expandedId === lp.id ? null : lp.id)}
              >
                <span className="font-medium flex-1">{lp.question}</span>
                <span className="flex-shrink-0 text-xs text-muted-foreground mt-0.5">
                  {lp.sourcePage && <span className="mr-1">p.{lp.sourcePage}</span>}
                  {expandedId === lp.id ? '▲' : '▼'}
                </span>
              </button>
              {expandedId === lp.id && (
                <div className="mb-2 bg-background border border-primary/20 rounded-lg p-3 text-foreground leading-relaxed whitespace-pre-wrap text-sm">
                  <p>{lp.explanation}</p>
                  {lp.hint && <p className="mt-2 text-xs text-muted-foreground italic">💡 {lp.hint}</p>}
                  <div className="mt-2 flex items-center gap-3">
                    <button
                      className="text-xs text-primary hover:underline"
                      onClick={() => onAskAI(lp.question)}
                    >🤔 進一步請教 AI</button>
                    {!savedIds.has(lp.id) && (
                      <button
                        className="text-xs text-muted-foreground hover:text-primary hover:underline"
                        onClick={() => handleSave(lp)}
                      >📌 加入筆記</button>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        {searchKeyword
          ? `搜尋「${searchKeyword}」：找到 ${filteredGroups.reduce((s, g) => s + g.points.length, 0)} 個知識點`
          : `共 ${totalCount} 個知識點，預設摺疊，點擊章節展開`
        }
      </p>

      {/* 章節列表（預設摺疊） */}
      {filteredGroups.map((group) => {
        const key = group.chapterId != null ? String(group.chapterId) : '__no_chapter__';
        const isOpen = openChapters[key] === true; // 預設摺疊
        return (
          <div key={key} className="border border-border rounded-xl overflow-hidden">
            {/* 章節標題 */}
            <button
              className="w-full flex items-center justify-between px-4 py-3 bg-muted/50 hover:bg-muted text-sm font-medium text-left"
              onClick={() => toggleChapter(key)}
            >
              <span className="truncate">{group.chapterTitle}</span>
              <span className="text-xs text-muted-foreground ml-2 flex-shrink-0">
                {group.points.length} 個知識點 {isOpen ? '▲' : '▼'}
              </span>
            </button>
            {/* 知識點列表 */}
            {isOpen && (
              <div className="divide-y divide-border">
                {group.points.map((lp) => {
                  return (
                  <div key={lp.id} className="px-4 py-2">
                    <div className="flex items-start gap-2">
                      <button
                        className="flex-1 text-left text-foreground hover:text-primary py-1"
                        onClick={() => setExpandedId(expandedId === lp.id ? null : lp.id)}
                      >
                        <span className="font-medium">{lp.question}</span>
                        {lp.sourcePage && <span className="ml-2 text-xs text-muted-foreground">📖 p.{lp.sourcePage}</span>}
                      </button>
                      {/* 收藏按鈕 */}
                      <button
                        className={`flex-shrink-0 mt-1 text-xs px-2 py-0.5 rounded border ${
                          savedIds.has(lp.id)
                            ? 'border-primary/30 text-primary bg-primary/10'
                            : 'border-border text-muted-foreground hover:border-primary hover:text-primary'
                        }`}
                        onClick={() => !savedIds.has(lp.id) && handleSave(lp)}
                        disabled={saveMutation.isPending}
                      >
                        {savedIds.has(lp.id) ? '✓ 已收藏' : '+ 收藏'}
                      </button>
                    </div>
                    {expandedId === lp.id && (
                      <div className="mt-2 mb-1 bg-primary/5 border border-primary/15 rounded-lg p-3 text-foreground leading-relaxed whitespace-pre-wrap">
                        <p>{lp.explanation}</p>
                        {lp.hint && <p className="mt-2 text-xs text-muted-foreground italic">💡 {lp.hint}</p>}
                        <div className="mt-2 flex items-center gap-3">
                          <button
                            className="text-xs text-primary hover:underline"
                            onClick={() => onAskAI(lp.question)}
                          >🤔 進一步請教 AI</button>
                          {!savedIds.has(lp.id) && (
                            <button
                              className="text-xs text-muted-foreground hover:text-primary hover:underline"
                              onClick={() => handleSave(lp)}
                            >📌 加入筆記</button>
                          )}
                        </div>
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
  );
}

// ─── 練習題 Tab ────────────────────────────────────────────────────────────────────────────────
function PracticeTab({ bookId, subjectName, bookTitle, isTabVisible }: { bookId: number; subjectName?: string; bookTitle?: string; isTabVisible?: (key: string) => boolean }) {
  // 來源模式：book = 書本練習題，teacher = 老師精選題，simulation = 精選模擬題，past = 歷屆考古題，wrongbook = 我的錯題本，mock = 模擬考試，linked_exam = 考古題練習
  const [sourceMode, setSourceMode] = useState<'book' | 'teacher' | 'simulation' | 'past' | 'wrongbook' | 'mock' | 'kb_exam' | 'essay' | 'linked_exam'>('book');
  // 考古題練習（linked_exam）相關 state
  const [linkedExamSourceBookId, setLinkedExamSourceBookId] = useState<number | null>(null);
  const [linkedExamAnswers, setLinkedExamAnswers] = useState<Record<string, string>>({});
  const [linkedExamRevealed, setLinkedExamRevealed] = useState<Record<string, boolean>>({});
  const [linkedExamPage, setLinkedExamPage] = useState(1);
  const LINKED_EXAM_PAGE_SIZE = 15;
  // 題庫中心（新）相關 state
  const [qbSelectedBookId, setQbSelectedBookId] = useState<number | null>(null);
  const [qbSelectedCategory, setQbSelectedCategory] = useState<{ examName: string | null; label: string; count: number } | null>(null);
  const [qbSelectedYear, setQbSelectedYear] = useState<string | null>(null); // 選中的年度
  const [qbPracticeCount, setQbPracticeCount] = useState<number | 'all'>(20);
  const [qbPracticeMode, setQbPracticeMode] = useState<'select' | 'practice'>('select');
  const [qbPracticeQuestions, setQbPracticeQuestions] = useState<any[]>([]);
  const [qbCurrentIdx, setQbCurrentIdx] = useState(0);
  const [qbSelectedOption, setQbSelectedOption] = useState<number | null>(null);
  const [qbSubmitted, setQbSubmitted] = useState(false);
  const [qbStarting, setQbStarting] = useState(false);
  // AI 變化題開關
  const { data: aiVariationToggle } = trpc.featureToggles.getAiVariation.useQuery();
  const aiVariationEnabled = aiVariationToggle?.enabled ?? true;

  // AI 變化題 state
  const [qbVariationMode, setQbVariationMode] = useState(false); // 是否在練變化題
  const [qbVariationQ, setQbVariationQ] = useState<{ question: string; options: string[]; correctIndex: number; explanation: string } | null>(null);
  const [qbVariationSelected, setQbVariationSelected] = useState<number | null>(null);
  const [qbVariationSubmitted, setQbVariationSubmitted] = useState(false);
  const [qbVariationLoading, setQbVariationLoading] = useState(false);
  // 模擬考試 state
  const [mockPhase, setMockPhase] = useState<'setup' | 'exam' | 'result'>('setup');
  const [mockChapterId, setMockChapterId] = useState<number | undefined>(undefined);
  const [mockCount, setMockCount] = useState(10);
  const [mockSecondsPerQ, setMockSecondsPerQ] = useState(10);
  const [mockQuestions, setMockQuestions] = useState<any[]>([]);
  const [mockCurrentIdx, setMockCurrentIdx] = useState(0);
  const [mockAnswers, setMockAnswers] = useState<Record<number, string>>({}); // questionId -> selected label
  const [mockQTimer, setMockQTimer] = useState(0); // 單題剩餘秒數
  const [mockTotalTimer, setMockTotalTimer] = useState(0); // 總剩餘秒數
  const [mockEnabled, setMockEnabled] = useState(false); // 控制 query 觸發
  const [mockQueryKey, setMockQueryKey] = useState(0); // 強制重新取題
  const [mockSourceBookId, setMockSourceBookId] = useState<number | undefined>(undefined); // 指定考古題書本 ID
  const mockQueryInput = useMemo(() => ({ bookId, chapterId: mockSourceBookId ? undefined : mockChapterId, count: mockCount, sourceBookId: mockSourceBookId }), [bookId, mockChapterId, mockCount, mockQueryKey, mockSourceBookId]);
  const { data: mockExamData, isLoading: mockLoading } = trpc.tutorChat.getMockExamQuestions.useQuery(
    mockQueryInput,
    { enabled: mockEnabled, staleTime: 0 }
  );
  // linkedExamBooks 在下方 linked_exam 區塊統一宣告
  const [selectedSourceId, setSelectedSourceId] = useState<number | null>(null);
  const [selectedSourceType, setSelectedSourceType] = useState<'exam_set' | 'real_exam' | 'ai_exam' | 'past_exam' | 'kb_exam'>('exam_set');
  // 簡答題作答區
  const [essayAnswers, setEssayAnswers] = useState<Record<string, string>>({});
  const [selectedChapterId, setSelectedChapterId] = useState<number | undefined>(undefined);
  const [questionType, setQuestionType] = useState<"all" | "unitqa" | "chapterqa" | "exam">("all");
  const [page, setPage] = useState(1);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  // AI 解題：儲存每道題的 AI 解題內容
  const [aiSolutions, setAiSolutions] = useState<Record<string, string>>({});
  const [solvingKey, setSolvingKey] = useState<string | null>(null);
  // 錯題本狀態
  const [wrongBookAdded, setWrongBookAdded] = useState<Record<string, boolean>>({});
  const [wrongBookIncludeResolved, setWrongBookIncludeResolved] = useState(false);
  const [wrongBookResolved, setWrongBookResolved] = useState<Record<number, boolean>>({});
  const [savedToNotes, setSavedToNotes] = useState<Record<number, boolean>>({});
  const [wrongBookSelectMode, setWrongBookSelectMode] = useState(false);
  const [wrongBookSelected, setWrongBookSelected] = useState<Set<number>>(new Set());

  // 申論題相關
  const [essayChapterId, setEssayChapterId] = useState<number | undefined>(undefined);
  const [essayRevealed, setEssayRevealed] = useState<Record<number, boolean>>({});
  // 申論題被隱藏時，若目前在申論題模式則自動切回書本練習題
  useEffect(() => {
    if (isTabVisible && !isTabVisible('essay') && sourceMode === 'essay') {
      setSourceMode('book');
    }
    // 書本練習題被隱藏時，若目前在書本練習題模式則自動切回第一個可用的 tab
    if (isTabVisible && !isTabVisible('practice_book') && sourceMode === 'book') {
      if (isTabVisible('practice_linked_exam')) setSourceMode('linked_exam');
      else if (isTabVisible('practice_mock')) setSourceMode('mock');
      else if (isTabVisible('practice_wrongbook')) setSourceMode('wrongbook');
      else if (isTabVisible('essay')) setSourceMode('essay');
    }
  }, [isTabVisible, sourceMode]);
  const { data: essayQuestionsData, isLoading: essayLoading } = trpc.tutorChat.getChapterEssayQuestions.useQuery(
    { bookId, chapterId: essayChapterId },
    { enabled: sourceMode === 'essay', staleTime: 30 * 1000 }
  );
  const essayQuestions = essayQuestionsData ?? [];

  const { data: chapters = [] } = trpc.tutorChat.getChapters.useQuery({ bookId });
  const { data: practiceData, isLoading } = trpc.tutorChat.getPracticeQuestions.useQuery({
    bookId,
    chapterId: selectedChapterId,
    type: questionType,
    page,
    pageSize: 10,
  }, { enabled: sourceMode === 'book' });
  const rawQuestions = practiceData?.items ?? [];
  const practiceTotal = practiceData?.total ?? 0;

  // 書本練習題：每次 data 更新時，對每題選項做一次 shuffle（文字一字不漏，只打亂順序）
  const questions = useMemo(() => {
    return rawQuestions.map((q: any) => {
      if (!q.options || q.options.length === 0) return q;
      // Fisher-Yates shuffle
      const shuffled = [...q.options];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      // 重新分配 A/B/C/D label，並找出正確答案的新 label
      const labels = ['A', 'B', 'C', 'D'];
      const relabeled = shuffled.map((opt: any, idx: number) => ({ ...opt, label: labels[idx] }));
      // 找出原正確答案的文字，對應到新 label
      const origCorrectOption = q.options.find((o: any) => o.label === q.correctAnswer);
      const newCorrectLabel = origCorrectOption
        ? (relabeled.find((o: any) => o.text === origCorrectOption.text)?.label ?? q.correctAnswer)
        : q.correctAnswer;
      return { ...q, options: relabeled, correctAnswer: newCorrectLabel };
    });
  }, [rawQuestions]);

  // 模擬考試：當 data 回來後，啟動考試
  useEffect(() => {
    if (mockEnabled && mockExamData && mockExamData.questions.length > 0) {
      // 對每題選項做 shuffle（文字一字不漏，只打亂順序）
      const shuffledQuestions = mockExamData.questions.map((q: any) => {
        if (!q.options || q.options.length === 0) return q;
        const shuffled = [...q.options];
        for (let i = shuffled.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        const labels = ['A', 'B', 'C', 'D'];
        const relabeled = shuffled.map((opt: any, idx: number) => ({ ...opt, label: labels[idx] }));
        const origCorrectOption = q.options.find((o: any) => o.label === q.correctAnswer);
        const newCorrectLabel = origCorrectOption
          ? (relabeled.find((o: any) => o.text === origCorrectOption.text)?.label ?? q.correctAnswer)
          : q.correctAnswer;
        return { ...q, options: relabeled, correctAnswer: newCorrectLabel };
      });
      setMockQuestions(shuffledQuestions);
      setMockCurrentIdx(0);
      setMockAnswers({});
      setMockQTimer(mockSecondsPerQ);
      setMockTotalTimer(mockExamData.questions.length * mockSecondsPerQ);
      setMockPhase('exam');
      setMockEnabled(false);
    }
  }, [mockEnabled, mockExamData]);

  // 模擬考試：單題倒數計時
  useEffect(() => {
    if (mockPhase !== 'exam') return;
    if (mockCurrentIdx >= mockQuestions.length) { setMockPhase('result'); return; }
    setMockQTimer(mockSecondsPerQ);
    const qInterval = setInterval(() => {
      setMockQTimer(prev => {
        if (prev <= 1) { clearInterval(qInterval); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(qInterval);
  }, [mockPhase, mockCurrentIdx, mockQuestions.length, mockSecondsPerQ]);

  // 單題時間到自動跳下一題
  useEffect(() => {
    if (mockPhase !== 'exam' || mockQTimer > 0) return;
    if (mockCurrentIdx < mockQuestions.length - 1) {
      setMockCurrentIdx(prev => prev + 1);
    } else {
      setMockPhase('result');
    }
  }, [mockQTimer, mockPhase, mockCurrentIdx, mockQuestions.length]);

  // 模擬考試：總倒數計時
  useEffect(() => {
    if (mockPhase !== 'exam') return;
    const totalInterval = setInterval(() => {
      setMockTotalTimer(prev => {
        if (prev <= 1) { clearInterval(totalInterval); setMockPhase('result'); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(totalInterval);
  }, [mockPhase]);

  // 老師精選題：來自智能題庫（exam_set）
  const { data: teacherSources = [], isLoading: teacherSourcesLoading } = trpc.tutorChat.getSubjectExamSourceList.useQuery(
    { bookId, sourceType: 'exam_set' },
    { enabled: sourceMode === 'teacher' }
  );
  // 精選模擬題：來自智能題庫（real_exam）
  const { data: simSources = [], isLoading: simSourcesLoading } = trpc.tutorChat.getSubjectExamSourceList.useQuery(
    { bookId, sourceType: 'real_exam' },
    { enabled: sourceMode === 'simulation' }
  );
  // 歷屆考古題：來自考題系統（past_exam）
  const { data: pastSources = [], isLoading: pastSourcesLoading } = trpc.tutorChat.getSubjectExamSourceList.useQuery(
    { bookId, sourceType: 'past_exam' },
    { enabled: sourceMode === 'past' }
  );
  // 考古題練習（linked_exam）：取得關聯的考古題來源書本列表（也用於模擬考出題來源選擇）
  const { data: linkedExamBooks = [], isLoading: linkedExamBooksLoading } = trpc.examSource.listLinkedBooks.useQuery(
    { targetBookId: bookId },
    { enabled: !!bookId }
  );
  // 取得選中的考古題來源書本的題目
  const { data: linkedExamData, isLoading: linkedExamLoading } = trpc.examSource.listLinkedApproved.useQuery(
    { targetBookId: bookId, sourceBookId: linkedExamSourceBookId! },
    { enabled: sourceMode === 'linked_exam' && !!linkedExamSourceBookId }
  );
  const linkedExamQuestions = linkedExamData?.questions ?? [];
  const linkedExamTotal = linkedExamData?.total ?? 0;
  // 考古題練習分頁題目
  const linkedExamPagedQuestions = useMemo(() => {
    const start = (linkedExamPage - 1) * LINKED_EXAM_PAGE_SIZE;
    return linkedExamQuestions.slice(start, start + LINKED_EXAM_PAGE_SIZE);
  }, [linkedExamQuestions, linkedExamPage, LINKED_EXAM_PAGE_SIZE]);
  const linkedExamTotalPages = Math.ceil(linkedExamTotal / LINKED_EXAM_PAGE_SIZE);
  // 題庫中心（新）：取得所有 published 題庫集（題庫書）
  const { data: qbBooks = [], isLoading: qbBooksLoading } = trpc.questionBankCenter.getBooksWithSets.useQuery(
    undefined,
    { enabled: sourceMode === 'linked_exam' }
  );
  // 題庫中心（新）：依選中題庫集取得考試類別（依年度+考試名稱兩層分組）
  const { data: qbCategoriesData, isLoading: qbCategoriesLoading } = trpc.questionBankCenter.getExamCategoriesBySet.useQuery(
    { bankSetId: qbSelectedBookId ?? 0 },
    { enabled: sourceMode === 'linked_exam' && !!qbSelectedBookId }
  );
  // 從兩層結構中取得當前年度的考試列表
  const qbYears = (qbCategoriesData as any)?.years ?? [];
  const qbNullCount = (qbCategoriesData as any)?.nullCount ?? 0; // 未分類題目數
  // 直接展開所有年度的考試分類，不需先選年度
  const qbAllExams: { examName: string; count: number }[] = qbYears.flatMap((y: any) => y.exams ?? []);
  const qbTotalCount = (qbCategoriesData as any)?.totalCount ?? 0;
  // 實際用於查詢的 examName：選了特定考試就用考試名稱，否則 undefined（全部）
  const qbEffectiveExamName = qbSelectedCategory?.examName ?? undefined;
  const qbQsQuery = trpc.questionBankCenter.getLinkedSets.useQuery(
    {
      bankSetId: qbSelectedBookId ?? 0,
      examName: qbEffectiveExamName,
      limit: typeof qbPracticeCount === 'number' ? qbPracticeCount : 999,
    },
    { enabled: false }
  );
  // 老師精選題（kb_exam）：來自考題管理上傳的解題書
  const { data: kbExamSources = [], isLoading: kbExamSourcesLoading } = trpc.tutorChat.getSubjectExamSourceList.useQuery(
    { bookId, sourceType: 'kb_exam' },
    { enabled: sourceMode === 'kb_exam' }
  );

  // (linked_exam state 已在上方宣告，此處為舊版殘留已移除)

  // 選定來源的題目
  const { data: sourceQData, isLoading: sourceQLoading } = trpc.tutorChat.getSubjectExamSourceQuestions.useQuery(
    { sourceId: selectedSourceId ?? 0, sourceType: selectedSourceType, page, pageSize: 20 },
    { enabled: (sourceMode === 'teacher' || sourceMode === 'simulation' || sourceMode === 'past' || sourceMode === 'kb_exam') && !!selectedSourceId }
  );

  const solveQuestionMutation = trpc.tutorChat.solveQuestion.useMutation({
    onSuccess: (data, variables) => {
      const key = (variables as any)._qKey as string;
      if (key) setAiSolutions(prev => ({ ...prev, [key]: data.explanation }));
      setSolvingKey(null);
    },
    onError: () => {
      setSolvingKey(null);
      toast.error('解題失敗，請稍後再試');
    },
  });

  // AI 變化題 mutation（題庫中心）
  const qbGenerateVariation = trpc.questionBankCenter.generateVariation.useMutation({
    onSuccess: (data) => {
      setQbVariationQ(data);
      setQbVariationSelected(null);
      setQbVariationSubmitted(false);
      setQbVariationLoading(false);
    },
    onError: () => {
      setQbVariationLoading(false);
      toast.error('AI 出題失敗，請稍後再試');
    },
  });

  const { data: wrongBookItems = [], isLoading: wrongBookLoading, refetch: refetchWrongBook } = trpc.tutorChat.getMyWrongBook.useQuery(
    { bookId, includeResolved: wrongBookIncludeResolved },
    { enabled: true }
  );
  // 用 questionId Set 持續追蹤哪些題目已加入錯題本
  const wrongBookQuestionIds = useMemo(() => new Set(wrongBookItems.map(i => i.questionId)), [wrongBookItems]);

  const resolveWrongBookMutation = trpc.tutorChat.resolveWrongBook.useMutation({
    onSuccess: (_data, variables) => {
      setWrongBookResolved(prev => ({ ...prev, [variables.questionId]: true }));
      refetchWrongBook();
      toast.success('已標記為已掌握');
    },
    onError: () => toast.error('操作失敗'),
  });

  const saveToNotesMutation = trpc.savedNotes.save.useMutation({
    onSuccess: (_data, variables) => {
      const id = (variables as any)._wrongBookId as number;
      if (id) setSavedToNotes(prev => ({ ...prev, [id]: true }));
      toast.success('已存入筆記本（錯題本資料夾）');
    },
    onError: () => toast.error('存入失敗'),
  });

  const batchDeleteWrongMutation = trpc.wrongQuestions.batchDelete.useMutation({
    onSuccess: () => {
      setWrongBookSelected(new Set());
      setWrongBookSelectMode(false);
      refetchWrongBook();
      toast.success('已移除選取的錯題');
    },
    onError: () => toast.error('移除失敗'),
  });

  const clearAllWrongMutation = trpc.wrongQuestions.clearAll.useMutation({
    onSuccess: () => {
      setWrongBookSelected(new Set());
      setWrongBookSelectMode(false);
      refetchWrongBook();
      toast.success('已清除所有錯題');
    },
    onError: () => toast.error('清除失敗'),
  });

  const addToWrongBookMutation = trpc.tutorChat.addToWrongBook.useMutation({
    onSuccess: (data, variables) => {
      const key = (variables as any)._qKey as string;
      // 無論是新加入還是重複，都標記為已加入
      if (key) setWrongBookAdded(prev => ({ ...prev, [key]: true }));
      if (data.alreadyExists) toast.info('此題已在錯題本中，不重複加入');
      else {
        toast.success('已加入錯題本');
        // 若目前在錯題本頁面，立即更新
        refetchWrongBook();
      }
    },
    onError: () => toast.error('加入失敗'),
  });

  const typeLabels = { all: "全部", unitqa: "精選考題", chapterqa: "精選簡答", exam: "考古題", review: "選擇題" };
  const typeColors = {
    all: "bg-muted text-foreground",
    unitqa: "bg-orange-100 text-orange-700",
    chapterqa: "bg-purple-100 text-purple-700",
    exam: "bg-amber-100 text-amber-700",
    review: "bg-blue-100 text-blue-700",
  };

  const handleAnswer = (qKey: string, label: string) => {
    if (revealed[qKey]) return;
    setAnswers((prev) => ({ ...prev, [qKey]: label }));
    // 點選後直接顯示答案，不需要二次確認
    setRevealed((prev) => ({ ...prev, [qKey]: true }));
  };

  const handleReveal = (qKey: string) => setRevealed((prev) => ({ ...prev, [qKey]: true }));

  const handleAddToWrongBook = (
    qKey: string,
    questionId: number,
    srcType: 'exam_set' | 'real_exam' | 'ai_exam',
    questionText: string,
    correctAnswer?: string,
    userAnswer?: string,
    options?: { label: string; text: string }[],
    chapterName?: string,
  ) => {
    if (wrongBookAdded[qKey]) return;
    addToWrongBookMutation.mutate({
      _qKey: qKey,
      questionId,
      sourceType: srcType,
      bookId,
      questionText,
      chapterName,
      correctAnswer,
      userAnswer,
      options,
    } as any);
  };

  return (
    <div className="w-full">
      <div className="max-w-4xl mx-auto px-4 py-4 space-y-4">
        {/* 來源切換：四分類 */}
        <div className="flex gap-2 items-center border-b border-border pb-3 flex-wrap">
          {/* 1. 書本練習題 */}
          {(isTabVisible ? isTabVisible('practice_book') : true) && (
          <button
            onClick={() => { setSourceMode('book'); setPage(1); setSelectedSourceId(null); }}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors border ${
              sourceMode === 'book' ? 'bg-primary text-white border-primary' : 'border-border text-muted-foreground hover:bg-muted'
            }`}
          >
            📚 書本練習題
          </button>
          )}
          {/* 2. 考古題練習 */}
          {(isTabVisible ? isTabVisible('practice_linked_exam') : true) && (
          <button
            onClick={() => { setSourceMode('linked_exam'); setLinkedExamSourceBookId(null); setLinkedExamAnswers({}); setLinkedExamRevealed({}); setLinkedExamPage(1); }}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors border ${
              sourceMode === 'linked_exam' ? 'bg-amber-600 text-white border-amber-600' : 'border-border text-muted-foreground hover:bg-muted'
            }`}
          >
            🗂️ 精選考古題
          </button>
          )}
          {/* 3. 模擬考試 */}
          {(isTabVisible ? isTabVisible('practice_mock') : true) && (
          <button
            onClick={() => { setSourceMode('mock'); setMockPhase('setup'); }}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors border ${
              sourceMode === 'mock' ? 'bg-violet-600 text-white border-violet-600' : 'border-border text-muted-foreground hover:bg-muted'
            }`}
          >
            ⏱️ 模擬考試
          </button>
          )}
          {/* 4. 我的錯題本 */}
          {(isTabVisible ? isTabVisible('practice_wrongbook') : true) && (
          <button
            onClick={() => { setSourceMode('wrongbook'); setPage(1); setSelectedSourceId(null); }}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors border ${
              sourceMode === 'wrongbook' ? 'bg-red-600 text-white border-red-600' : 'border-border text-muted-foreground hover:bg-muted'
            }`}
          >
            📌 我的錯題本
          </button>
          )}
          {/* 5. 申論題 */}
          {(isTabVisible ? isTabVisible('essay') : true) && (
          <button
            onClick={() => { setSourceMode('essay'); setEssayChapterId(undefined); }}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors border ${
              sourceMode === 'essay' ? 'bg-blue-600 text-white border-blue-600' : 'border-border text-muted-foreground hover:bg-muted'
            }`}
          >
            ✍️ 申論題
          </button>
          )}
          {/* 老師精選題按鈕暫時隱藏（重複按鈕已移除）*/}
        </div>

        {/* 模擬考試 */}
        {sourceMode === 'mock' && (
          <div className="space-y-4">
            {/* 設定頁 */}
            {mockPhase === 'setup' && (
              <div className="max-w-lg mx-auto space-y-5 pt-4">
                <h3 className="text-lg font-semibold text-foreground">⚙️ 模擬考試設定</h3>
                {/* 出題來源選擇（書本練習題 toggle 開啟，或有考古題書時才顯示） */}
                {(linkedExamBooks.length > 0 || (isTabVisible ? isTabVisible('practice_book') : true)) && (
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground">出題來源</label>
                  <select
                    className="w-full text-sm border border-border rounded-lg px-3 py-2 bg-background"
                    value={mockSourceBookId ?? ""}
                    onChange={e => {
                      const val = e.target.value ? parseInt(e.target.value) : undefined;
                      setMockSourceBookId(val);
                      if (val) setMockChapterId(undefined); // 考古題不支援章節範圍
                    }}
                  >
                    {(isTabVisible ? isTabVisible('practice_book') : true) && (
                      <option value="">📚 書本練習題</option>
                    )}
                    {(linkedExamBooks as any[]).map((book: any) => (
                      <option key={book.sourceBookId} value={book.sourceBookId}>
                        📜 {book.sourceBookTitle}
                      </option>
                    ))}
                  </select>
                </div>
                )}
                {/* 章節選擇（考古題來源時隱藏） */}
                {!mockSourceBookId && (
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground">考試範圍</label>
                  <select
                    className="w-full text-sm border border-border rounded-lg px-3 py-2 bg-background"
                    value={mockChapterId ?? ""}
                    onChange={e => setMockChapterId(e.target.value ? parseInt(e.target.value) : undefined)}
                  >
                    <option value="">全部章節</option>
                    {chapters.filter(c => !c.parentChapterId).map(c => (
                      <option key={c.id} value={c.id}>{c.title}</option>
                    ))}
                  </select>
                </div>
                )}
                {/* 題數 */}
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-foreground">題數</label>
                  <input
                    type="number" min={1} max={100}
                    className="w-full text-sm border border-border rounded-lg px-3 py-2 bg-background"
                    value={mockCount}
                    onChange={e => setMockCount(Math.max(1, Math.min(100, parseInt(e.target.value) || 10)))}
                  />
                </div>
                {/* 每題秒數 */}
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-foreground">每題思考時間（秒）</label>
                  <input
                    type="number" min={5} max={300}
                    className="w-full text-sm border border-border rounded-lg px-3 py-2 bg-background"
                    value={mockSecondsPerQ}
                    onChange={e => setMockSecondsPerQ(Math.max(5, Math.min(300, parseInt(e.target.value) || 10)))}
                  />
                  <p className="text-xs text-muted-foreground">預計總考試時間：{Math.floor(mockCount * mockSecondsPerQ / 60)} 分 {mockCount * mockSecondsPerQ % 60} 秒</p>
                </div>
                <button
                  className="w-full py-2.5 bg-violet-600 text-white rounded-xl font-medium hover:bg-violet-700 transition-colors disabled:opacity-50"
                  disabled={mockLoading}
                  onClick={() => { setMockQueryKey(k => k + 1); setMockEnabled(true); }}
                >
                  {mockLoading ? '取題中...' : '開始考試'}
                </button>
                {mockExamData && mockExamData.questions.length === 0 && (
                  <p className="text-center text-sm text-red-500">此範圍尚無練習題目，請先在書本練習題中答題。</p>
                )}
              </div>
            )}

            {/* 作答頁 */}
            {mockPhase === 'exam' && mockQuestions.length > 0 && (() => {
              const q = mockQuestions[mockCurrentIdx];
              const totalSecs = mockQuestions.length * mockSecondsPerQ;
              const totalMins = Math.floor(mockTotalTimer / 60);
              const totalSec2 = mockTotalTimer % 60;
              const qPct = (mockQTimer / mockSecondsPerQ) * 100;
              const totalPct = (mockTotalTimer / totalSecs) * 100;
              return (
                <div className="space-y-4">
                  {/* 頂部狀態列 */}
                  <div className="flex items-center justify-between gap-4 bg-muted/40 rounded-xl px-4 py-2.5">
                    <span className="text-sm font-medium text-foreground">{mockCurrentIdx + 1} / {mockQuestions.length} 題</span>
                    <div className="flex items-center gap-3">
                      {/* 單題倒數 */}
                      <div className="flex items-center gap-1.5">
                        <div className="w-20 h-1.5 bg-muted rounded-full overflow-hidden">
                          <div className="h-full bg-violet-500 transition-all" style={{ width: `${qPct}%` }} />
                        </div>
                        <span className={`text-xs font-mono font-semibold ${mockQTimer <= 3 ? 'text-red-500' : 'text-violet-600'}`}>{mockQTimer}s</span>
                      </div>
                      {/* 總倒數 */}
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-muted-foreground">總剩：</span>
                        <div className="w-24 h-1.5 bg-muted rounded-full overflow-hidden">
                          <div className="h-full bg-amber-400 transition-all" style={{ width: `${totalPct}%` }} />
                        </div>
                        <span className={`text-xs font-mono font-semibold ${mockTotalTimer <= 30 ? 'text-red-500' : 'text-amber-600'}`}>{totalMins}:{String(totalSec2).padStart(2,'0')}</span>
                      </div>
                    </div>
                    <button
                      className="text-xs text-muted-foreground hover:text-foreground border border-border rounded-lg px-2 py-1"
                      onClick={() => setMockPhase('result')}
                    >交卷</button>
                  </div>

                  {/* 題目內容 */}
                  <div className="border border-border rounded-2xl p-5 bg-card space-y-4">
                    <div className="flex items-start gap-2">
                      <span className="text-xs bg-violet-100 text-violet-700 px-2 py-0.5 rounded-full font-medium shrink-0 mt-0.5">Q{mockCurrentIdx + 1}</span>
                      <span className="text-xs text-muted-foreground shrink-0 mt-0.5">{q.chapterTitle}</span>
                    </div>
                    <p className="text-sm font-medium text-foreground leading-relaxed">{q.question}</p>
                    <div className="space-y-2">
                      {q.options.map((opt: { label: string; text: string }, optIdx: number) => {
                        const isSelected = mockAnswers[q.id] === opt.label;
                        return (
                          <button
                            key={`${q.id}-${opt.label}-${optIdx}`}
                            className={`w-full text-left px-3 py-2.5 rounded-xl border text-sm transition-colors ${
                              isSelected ? 'bg-violet-100 border-violet-400 text-violet-800 font-medium' : 'border-border hover:bg-muted'
                            }`}
                            onClick={() => {
                              setMockAnswers(prev => ({ ...prev, [q.id]: opt.label }));
                              // 選完自動跳下一題
                              setTimeout(() => {
                                if (mockCurrentIdx < mockQuestions.length - 1) setMockCurrentIdx(prev => prev + 1);
                                else setMockPhase('result');
                              }, 300);
                            }}
                          >
                            <span className="font-semibold mr-2">{opt.label}.</span>{opt.text.replace(/^[A-Da-d][.、．]\s*/, '')}
                          </button>
                        );
                      })}
                    </div>
                    {/* 跳過按鈕 */}
                    <button
                      className="text-xs text-muted-foreground underline"
                      onClick={() => {
                        if (mockCurrentIdx < mockQuestions.length - 1) setMockCurrentIdx(prev => prev + 1);
                        else setMockPhase('result');
                      }}
                    >跳過此題</button>
                  </div>
                </div>
              );
            })()}

            {/* 結果頁 */}
            {mockPhase === 'result' && (() => {
              const correct = mockQuestions.filter(q => mockAnswers[q.id] === q.correctAnswer).length;
              const total = mockQuestions.length;
              const rate = total > 0 ? Math.round((correct / total) * 100) : 0;
              const timeUsed = mockQuestions.length * mockSecondsPerQ - mockTotalTimer;
              const minsUsed = Math.floor(timeUsed / 60);
              const secsUsed = timeUsed % 60;
              return (
                <div className="space-y-4">
                  {/* 結果摘要 */}
                  <div className="bg-gradient-to-br from-violet-50 to-indigo-50 border border-violet-200 rounded-2xl p-5 text-center space-y-2">
                    <p className="text-4xl font-bold text-violet-700">{rate}%</p>
                    <p className="text-sm text-muted-foreground">答對 {correct} / {total} 題</p>
                    {timeUsed > 0 && <p className="text-xs text-muted-foreground">用時 {minsUsed > 0 ? `${minsUsed}分` : ''}{secsUsed}秒</p>}
                    <div className="flex justify-center gap-3 pt-2">
                      <button
                        className="px-4 py-2 bg-violet-600 text-white rounded-xl text-sm font-medium hover:bg-violet-700 transition-colors"
                        onClick={() => { setMockPhase('setup'); setMockQuestions([]); setMockAnswers({}); }}
                      >再考一次</button>
                      <button
                        className="px-4 py-2 border border-border rounded-xl text-sm text-muted-foreground hover:bg-muted transition-colors"
                        onClick={() => setSourceMode('book')}
                      >返回練習題</button>
                    </div>
                  </div>

                  {/* 錯題明細 */}
                  {mockQuestions.some(q => mockAnswers[q.id] !== q.correctAnswer) && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-semibold text-foreground">錯題明細</h4>
                        <button
                          className="text-xs px-3 py-1.5 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
                          onClick={() => {
                            mockQuestions.forEach(q => {
                              const userAns = mockAnswers[q.id];
                              if (userAns === q.correctAnswer) return;
                              const qKey = `mock-${q.id}`;
                              if (wrongBookAdded[qKey] || wrongBookQuestionIds.has(q.id)) return;
                              handleAddToWrongBook(
                                qKey, q.id, 'ai_exam', q.question,
                                q.correctAnswer, userAns,
                                q.options, q.chapterTitle
                              );
                            });
                          }}
                        >📌 全部加入錯題本</button>
                      </div>
                      {mockQuestions.map((q, idx) => {
                        const userAns = mockAnswers[q.id];
                        const isCorrect = userAns === q.correctAnswer;
                        if (isCorrect) return null;
                        const qKey = `mock-${q.id}`;
                        const alreadyAdded = wrongBookAdded[qKey] || wrongBookQuestionIds.has(q.id);
                        return (
                          <div key={q.id} className="border border-red-200 bg-red-50/50 rounded-xl p-4 space-y-2">
                            <div className="flex items-center gap-2">
                              <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded-full font-medium">Q{idx + 1}</span>
                              <span className="text-xs text-muted-foreground">{q.chapterTitle}</span>
                              <button
                                className={`ml-auto text-xs px-2.5 py-1 rounded-lg border transition-colors ${
                                  alreadyAdded ? 'bg-red-50 text-red-600 border-red-300' : 'border-border text-muted-foreground hover:bg-muted'
                                }`}
                                disabled={alreadyAdded}
                                onClick={() => handleAddToWrongBook(
                                  qKey, q.id, 'ai_exam', q.question,
                                  q.correctAnswer, userAns,
                                  q.options, q.chapterTitle
                                )}
                              >
                                📌 {alreadyAdded ? '已入錯題本' : '加入錯題本'}
                              </button>
                            </div>
                            <p className="text-sm text-foreground leading-relaxed">{q.question}</p>
                            <div className="flex gap-3 text-xs">
                              <span className="text-red-600">我的答案：{userAns ?? '未作答'}</span>
                              <span className="text-green-700">正確答案：{q.correctAnswer}</span>
                            </div>
                            {q.hint && <p className="text-xs text-muted-foreground bg-white rounded-lg p-2 border border-border">💡 {q.hint}</p>}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* 全對提示 */}
                  {mockQuestions.every(q => mockAnswers[q.id] === q.correctAnswer) && (
                    <div className="text-center py-4 text-emerald-600 font-medium">🎉 全部答對！小筆記與有餘。</div>
                  )}
                </div>
              );
            })()}
          </div>
        )}

        {/* 書本練習題篩選列（practice_book toggle 開啟時才顯示） */}
        {sourceMode === 'book' && (isTabVisible ? isTabVisible('practice_book') : true) && (
          <div className="flex flex-wrap gap-2 items-center">
            {chapters.length > 0 && (
              <select
                className="text-xs border border-border rounded-lg px-2 py-1 bg-background"
                value={selectedChapterId ?? ""}
                onChange={(e) => { setSelectedChapterId(e.target.value ? parseInt(e.target.value) : undefined); setPage(1); }}
              >
                <option value="">全部章節</option>
                {chapters.filter((c) => !c.parentChapterId).map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
            )}
          </div>
        )}

        {/* 歷屆考古題：來源選擇 */}
        {sourceMode === 'past' && !selectedSourceId && (
          <div>
            {pastSourcesLoading ? (
              <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
            ) : pastSources.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <ListChecks className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p>此類科尚未設定歷屆考古題來源</p>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground mb-3">選擇要練習的考古題：</p>
                {(pastSources as any[]).map(src => (
                  <button
                    key={src.id}
                    onClick={() => { setSelectedSourceId(src.sourceId); setSelectedSourceType('past_exam'); setPage(1); setAnswers({}); setRevealed({}); setEssayAnswers({}); }}
                    className="w-full text-left px-4 py-3 border border-border rounded-xl hover:bg-muted/60 transition-colors flex items-center justify-between group"
                  >
                    <div>
                      <p className="text-sm font-medium">{src.title}</p>
                      {src.totalQuestions && <p className="text-xs text-muted-foreground mt-0.5">共 {src.totalQuestions} 題</p>}
                    </div>
                    <ChevronDown className="w-4 h-4 text-muted-foreground -rotate-90 group-hover:text-foreground" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 老師精選題（kb_exam）：來源選擇 */}
        {sourceMode === 'kb_exam' && !selectedSourceId && (
          <div className="border border-border rounded-2xl p-4 bg-card">
            {kbExamSourcesLoading ? (
              <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
            ) : kbExamSources.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <ListChecks className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p>目前尚無老師精選題</p>
                <p className="text-xs mt-1">請聯絡老師上傳解題書並完成拆解</p>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground mb-3">選擇要練習的老師精選題庫：</p>
                {kbExamSources.map(src => (
                  <button
                    key={src.id}
                    onClick={() => { setSelectedSourceId(src.sourceId); setSelectedSourceType('kb_exam'); setPage(1); setAnswers({}); setRevealed({}); }}
                    className="w-full text-left px-4 py-3 border border-border rounded-xl hover:bg-muted/60 transition-colors flex items-center justify-between group"
                  >
                    <div>
                      <p className="text-sm font-medium text-foreground">{src.title}</p>
                      {src.totalQuestions != null && <p className="text-xs text-muted-foreground mt-0.5">共 {src.totalQuestions} 題</p>}
                    </div>
                    <ChevronDown className="w-4 h-4 text-muted-foreground group-hover:text-foreground rotate-[-90deg] transition-transform" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {/* 老師精選題 / 精選模擬題：來源選擇 */}
        {(sourceMode === 'teacher' || sourceMode === 'simulation') && !selectedSourceId && (
          <div>
            {(sourceMode === 'teacher' ? teacherSourcesLoading : simSourcesLoading) ? (
              <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
            ) : (sourceMode === 'teacher' ? teacherSources : simSources).length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <ListChecks className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p>此類科尚未設定{sourceMode === 'teacher' ? '老師精選題' : '精選模擬題'}來源</p>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground mb-3">選擇要練習的題庫：</p>
                {(sourceMode === 'teacher' ? teacherSources : simSources).map(src => (
                  <button
                    key={src.id}
                    onClick={() => { setSelectedSourceId(src.sourceId); setSelectedSourceType(sourceMode === 'teacher' ? 'exam_set' : 'real_exam'); setPage(1); setAnswers({}); setRevealed({}); }}
                    className="w-full text-left px-4 py-3 border border-border rounded-xl hover:bg-muted/60 transition-colors flex items-center justify-between group"
                  >
                    <div>
                      <p className="text-sm font-medium text-foreground">{src.title}</p>
                      {src.totalQuestions && <p className="text-xs text-muted-foreground mt-0.5">共 {src.totalQuestions} 題</p>}
                    </div>
                    <ChevronDown className="w-4 h-4 text-muted-foreground group-hover:text-foreground rotate-[-90deg] transition-transform" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 老師精選題 / 精選模擬題：題目列表 */}
        {(sourceMode === 'teacher' || sourceMode === 'simulation' || sourceMode === 'past' || sourceMode === 'kb_exam') && !!selectedSourceId && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <button
                onClick={() => { setSelectedSourceId(null); setPage(1); }}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                <ChevronDown className="w-3 h-3 rotate-90" />返回題庫列表
              </button>
              {sourceQData && <span className="text-xs text-muted-foreground">{sourceQData.title} · 共 {sourceQData.total} 題</span>}
            </div>
            {sourceQLoading ? (
              <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
            ) : !sourceQData || sourceQData.questions.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <ListChecks className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p>此題庫尚無題目</p>
              </div>
            ) : (
              <div className="space-y-4">
                {sourceQData.questions.map((q, idx) => {
                  const qKey = `src-${selectedSourceType}-${selectedSourceId}-${q.id}-${idx}`;
                  const isRevealed = revealed[qKey];
                  const selectedAns = answers[qKey];
                  const tagColor = sourceMode === 'teacher' ? 'bg-green-100 text-green-700' : sourceMode === 'past' ? 'bg-amber-100 text-amber-700' : sourceMode === 'kb_exam' ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700';
                  const tagLabel = sourceMode === 'teacher' ? '老師精選題' : sourceMode === 'past' ? '歷屆考古題' : sourceMode === 'kb_exam' ? '老師精選題' : '精選模擬題';
                  const isEssay = (q as any).questionType === 'essay';
                  return (
                    <div key={qKey} className="border border-border rounded-2xl p-4 bg-card space-y-3">
                      <div className="flex items-start gap-2">
                        <span className="text-xs text-muted-foreground font-medium mt-0.5">Q{(page - 1) * 20 + idx + 1}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${tagColor}`}>{tagLabel}</span>
                        {(q as any).year && <span className="text-xs text-muted-foreground">{(q as any).year}年</span>}
                      </div>
                      <p className="text-sm font-medium text-foreground leading-relaxed">{cleanMarkdown(q.questionText)}</p>

                      {/* 選項（選擇題）或作答區（簡答題）*/}
                      {isEssay ? (
                        <div className="space-y-2">
                          <textarea
                            className="w-full border border-border rounded-lg p-3 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-primary"
                            rows={4}
                            placeholder="請在此輸入您的作答..."
                            value={essayAnswers[qKey] ?? ''}
                            onChange={e => setEssayAnswers(p => ({ ...p, [qKey]: e.target.value }))}
                            disabled={isRevealed}
                          />
                          {!isRevealed && (
                            <button
                              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-500 text-white hover:bg-amber-600 transition-colors"
                              onClick={() => setRevealed(p => ({ ...p, [qKey]: true }))}
                            >
                              查看參考答案
                            </button>
                          )}
                        </div>
                      ) : (
                        q.options && q.options.length > 0 && (
                        <div className="space-y-1.5">
                          {q.options.map((opt: { label: string; text: string }, optIdx: number) => {
                            const isSelected = selectedAns === opt.label;
                            const isCorrect = opt.label === q.correctAnswer;
                            let btnClass = "w-full text-left px-3 py-2 rounded-lg border text-sm transition-colors ";
                            if (isRevealed) {
                              btnClass += isCorrect ? "bg-green-50 border-green-400 text-green-800 font-medium" : isSelected ? "bg-red-50 border-red-300 text-red-700" : "border-border text-muted-foreground";
                            } else {
                              btnClass += isSelected ? "bg-primary/10 border-primary text-primary" : "border-border hover:bg-muted";
                            }
                            return (
                              <button key={`${qKey}-opt-${optIdx}`} className={btnClass} onClick={() => { if (!isRevealed) { setAnswers(p => ({ ...p, [qKey]: opt.label })); setRevealed(p => ({ ...p, [qKey]: true })); } }} disabled={isRevealed}>
                                <span className="font-medium mr-2">{opt.label}.</span>{cleanMarkdownOption(opt.text)}
                                {isRevealed && isCorrect && <span className="ml-2 text-green-600">✓</span>}
                              </button>
                            );
                          })}
                        </div>
                        )
                      )}

                      {/* 解析 */}
                      {isRevealed && q.explanation && (
                        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 leading-relaxed">
                          <span className="font-semibold text-amber-700">
                            {sourceMode === 'teacher' ? '📝 老師解析：' : sourceMode === 'past' ? '📜 參考答案：' : '🧠 智能解析：'}
                          </span>{cleanMarkdown(q.explanation)}
                        </div>
                      )}
                      {/* 簡答題揭曉後顯示正確答案 */}
                      {isEssay && isRevealed && q.correctAnswer && !q.explanation && (
                        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 leading-relaxed">
                          <span className="font-semibold text-amber-700">📜 參考答案：</span>{q.correctAnswer}
                        </div>
                      )}

                      {/* 按鈕列 */}
                      <div className="flex flex-wrap gap-2 pt-1 border-t border-border/50">
                        {/* 老師解析按鈕：有預存解析時顯示，無解析時隱藏 */}
                        {q.explanation ? (
                          <button
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                              !isRevealed ? 'bg-amber-500 text-white hover:bg-amber-600' : 'bg-amber-50 text-amber-700 border border-amber-300'
                            }`}
                            onClick={() => handleReveal(qKey)}
                          >
                            <span>📝</span>{isRevealed ? '已顯示解析' : '查看答案與解析'}
                          </button>
                        ) : (
                          !isRevealed && (
                            <button
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-primary text-white hover:bg-primary/90 transition-colors"
                              onClick={() => handleReveal(qKey)}
                            >
                              查看答案
                            </button>
                          )
                        )}
                        {/* 加入錯題本 */}
                        <button
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                            (wrongBookAdded[qKey] || wrongBookQuestionIds.has(q.id)) ? 'bg-red-50 text-red-600 border-red-300' : 'border-border text-muted-foreground hover:bg-muted'
                          }`}
                          onClick={() => handleAddToWrongBook(qKey, q.id, sourceMode === 'teacher' ? 'exam_set' : sourceMode === 'simulation' ? 'real_exam' : sourceMode === 'past' ? 'past_exam' : 'ai_exam', q.questionText, q.correctAnswer ?? undefined, answers[qKey], q.options as { label: string; text: string }[] | undefined)}
                          disabled={wrongBookAdded[qKey] || wrongBookQuestionIds.has(q.id)}
                        >
                          📌 {(wrongBookAdded[qKey] || wrongBookQuestionIds.has(q.id)) ? '已入錯題本' : '加入錯題本'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {/* 分頁 */}
            {sourceQData && sourceQData.total > 20 && (
              <div className="flex justify-center gap-2 py-4">
                <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage(p => p - 1)}>上一頁</Button>
                <span className="text-sm text-muted-foreground self-center">第 {page} 頁</span>
                <Button variant="outline" size="sm" disabled={sourceQData.questions.length < 20} onClick={() => setPage(p => p + 1)}>下一頁</Button>
              </div>
            )}
          </div>
        )}

        {/* 書本練習題題目列表 */}
        {sourceMode === 'book' && (
          <div>
          {isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
        ) : questions.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <ListChecks className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p>此篩選條件下沒有題目</p>
          </div>
        ) : (
          <div className="space-y-4">
            {questions.map((q, idx) => {
              const qKey = `${q.type}-${q.id}`;
              const isRevealed = revealed[qKey];
              const selectedAns = answers[qKey];
              return (
                <div key={qKey} className="border border-border rounded-2xl p-4 bg-card space-y-3">
                  <div className="flex items-start gap-2">
                    <span className="text-xs text-muted-foreground font-medium mt-0.5">Q{(page - 1) * 10 + idx + 1}</span>
                    {q.examSetName && <span className="text-xs text-muted-foreground">({q.examSetName})</span>}
                    {q.pageRef && <span className="text-xs text-muted-foreground ml-auto">第 {q.pageRef} 頁</span>}
                  </div>
                  <p className="text-sm font-medium text-foreground leading-relaxed">{q.questionText}</p>

                  {/* 選擇題選項 */}
                  {q.options && q.options.length > 0 && (
                    <div className="space-y-1.5">
                      {q.options.map((opt: { label: string; text: string; isCorrect?: boolean }, optIdx: number) => {
                        const isSelected = selectedAns === opt.label;
                        const isCorrect = opt.label === q.correctAnswer;
                        let btnClass = "w-full text-left px-3 py-2 rounded-lg border text-sm transition-colors ";
                        if (isRevealed) {
                          btnClass += isCorrect ? "bg-green-50 border-green-400 text-green-800 font-medium" : isSelected ? "bg-red-50 border-red-300 text-red-700" : "border-border text-muted-foreground";
                        } else {
                          btnClass += isSelected ? "bg-primary/10 border-primary text-primary" : "border-border hover:bg-muted";
                        }
                        return (
                          <button key={`${qKey}-opt-${optIdx}`} className={btnClass} onClick={() => handleAnswer(qKey, opt.label)} disabled={isRevealed}>
                            <span className="font-medium mr-2">{opt.label}.</span>{opt.text.replace(/^[A-Da-d][.、．]\s*/, '')}
                            {isRevealed && isCorrect && <span className="ml-2 text-green-600">✓</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* 簡答題 */}
                  {q.type === "chapterqa" && (
                    <div>
                      <button
                        className="text-xs text-primary underline flex items-center gap-1"
                        onClick={() => handleReveal(qKey)}
                      >
                        {isRevealed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        {isRevealed ? "收起答案" : "查看答案"}
                      </button>
                      {isRevealed && q.answer && (
                        <div className="mt-2 p-3 bg-green-50 border border-green-200 rounded-lg text-sm text-green-800 leading-relaxed">
                          {q.answer}
                        </div>
                      )}
                    </div>
                  )}

                  {/* 解析 */}
                  {isRevealed && q.explanation && (
                    <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-800 leading-relaxed">
                      <span className="font-medium">解析：</span>{q.explanation}
                    </div>
                  )}

                  {/* 錯題本按鈕 */}
                  <div className="flex flex-wrap gap-2 pt-1 border-t border-border/50">
                    <button
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        (wrongBookAdded[qKey] || wrongBookQuestionIds.has(q.id)) ? 'bg-red-50 text-red-600 border-red-300' : 'border-border text-muted-foreground hover:bg-muted'
                      }`}
                      onClick={() => handleAddToWrongBook(qKey, q.id, 'ai_exam', q.questionText, q.correctAnswer ?? undefined, answers[qKey], q.options as { label: string; text: string }[] | undefined, (q as any).chapterTitle ?? undefined)}
                      disabled={wrongBookAdded[qKey] || wrongBookQuestionIds.has(q.id)}
                    >
                      📌 {(wrongBookAdded[qKey] || wrongBookQuestionIds.has(q.id)) ? '已入錯題本' : '加入錯題本'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
          {/* 書本練習題分頁 */}
          {questions.length > 0 && (
            <div className="flex justify-center items-center gap-2 py-4">
              <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>上一頁</Button>
              <span className="text-sm text-muted-foreground">
                第 {page} 頁{practiceTotal > 0 ? ` / 共 ${Math.ceil(practiceTotal / 10)} 頁（${practiceTotal} 題）` : ''}
              </span>
              <Button variant="outline" size="sm" disabled={page * 10 >= practiceTotal} onClick={() => setPage((p) => p + 1)}>下一頁</Button>
            </div>
          )}
        </div>
        )}

        {/* ── 申論題 ── */}
        {sourceMode === 'essay' && (
          <div className="space-y-4">
            {/* 章節筛選 */}
            <div className="flex flex-wrap gap-2 items-center">
              {chapters.length > 0 && (
                <select
                  className="text-xs border border-border rounded-lg px-2 py-1 bg-background"
                  value={essayChapterId ?? ""}
                  onChange={(e) => { setEssayChapterId(e.target.value ? parseInt(e.target.value) : undefined); setEssayRevealed({}); }}
                >
                  <option value="">全部章節</option>
                  {chapters.filter((c) => !c.parentChapterId).map((c) => (
                    <option key={c.id} value={c.id}>{c.title}</option>
                  ))}
                </select>
              )}
            </div>

            {/* 申論題列表 */}
            {essayLoading ? (
              <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
            ) : essayQuestions.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <div className="text-4xl mb-3">✍️</div>
                <p>此節尚無申論題</p>
                <p className="text-xs mt-1">請老師在後台為此章節生成申論題</p>
              </div>
            ) : (
              <div className="space-y-4">
                {essayQuestions.map((q, idx) => {
                  const isRevealed = essayRevealed[q.id];
                  const diffColor = q.difficulty === 'easy' ? 'bg-green-100 text-green-700' : q.difficulty === 'hard' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700';
                  const diffLabel = q.difficulty === 'easy' ? '簡單' : q.difficulty === 'hard' ? '困難' : '中等';
                  return (
                    <div key={q.id} className="border border-border rounded-2xl p-4 bg-card space-y-3">
                      <div className="flex items-start gap-2 flex-wrap">
                        <span className="text-xs text-muted-foreground font-medium mt-0.5">Q{idx + 1}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${diffColor}`}>{diffLabel}</span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">申論題</span>
                      </div>
                      <p className="text-sm font-medium text-foreground leading-relaxed">{q.question}</p>

                      {/* 參考答案展開按鈕 */}
                      <div>
                        <button
                          className="text-xs text-primary underline flex items-center gap-1"
                          onClick={() => setEssayRevealed(p => ({ ...p, [q.id]: !p[q.id] }))}
                        >
                          {isRevealed
                            ? <><span>▲</span>收起參考答案</>
                            : <><span>▼</span>查看參考答案</>}
                        </button>
                        {isRevealed && q.referenceAnswer && (
                          <div className="mt-2 p-3 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-900 leading-relaxed">
                            <span className="font-semibold text-blue-700">📝 參考答案：</span>
                            <div className="mt-1 whitespace-pre-wrap">{q.referenceAnswer}</div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── 考古題練習（題庫中心） ── */}
        {sourceMode === 'linked_exam' && (
          <div className="space-y-5">
            {qbPracticeMode === 'select' ? (
              <>
                {/* 層一：選題庫書 */}
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-foreground">📚 選擇題庫書</label>
                  {qbBooksLoading ? (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
                      <Loader2 className="w-4 h-4 animate-spin" /> 載入中…
                    </div>
                  ) : (qbBooks as any[]).length === 0 ? (
                    <div className="text-center py-12 text-muted-foreground">
                      <span className="text-4xl block mb-3">📜</span>
                      <p className="font-medium">尚未有考古題</p>
                      <p className="text-xs mt-1">請等待老師上傳題庫</p>
                    </div>
                  ) : (
                    <select
                      value={qbSelectedBookId ?? ''}
                      onChange={e => {
                        const val = e.target.value ? Number(e.target.value) : null;
                        setQbSelectedBookId(val);
                        setQbSelectedCategory(null);
                      }}
                      className="w-full border border-border rounded-xl px-4 py-2.5 text-sm bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="">— 請選擇書本 —</option>
                      {(qbBooks as any[]).map((b: any) => (
                        <option key={b.id} value={b.id}>{b.title}</option>
                      ))}
                    </select>
                  )}
                </div>

                {/* 層二：選考試類別（直接展開所有考試，不需先選年度） */}
                {qbSelectedBookId && (
                  <div className="space-y-2">
                    <label className="text-sm font-semibold text-foreground">📝 選擇考試類別</label>
                    {qbCategoriesLoading ? (
                      <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
                        <Loader2 className="w-4 h-4 animate-spin" /> 載入中…
                      </div>
                    ) : qbAllExams.length === 0 ? (
                      <div className="text-sm text-muted-foreground py-2">此題庫尚無已審核的題目{qbNullCount > 0 ? `（另有 ${qbNullCount} 題未分類，請管理員設定來源標籤）` : ''}</div>
                    ) : (
                      <select
                        value={qbSelectedCategory?.examName ?? ''}
                        onChange={e => {
                          if (!e.target.value) { setQbSelectedCategory(null); return; }
                          const found = qbAllExams.find((ex: any) => ex.examName === e.target.value);
                          setQbSelectedCategory(found ? { examName: found.examName, label: `${found.examName}（${found.count}題）`, count: found.count } : null);
                        }}
                        className="w-full border border-border rounded-xl px-4 py-2.5 text-sm bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                      >
                        <option value="">— 全部（{qbTotalCount}題）—</option>
                        {qbAllExams.map((ex: any) => (
                          <option key={ex.examName} value={ex.examName}>
                            {ex.examName}（{ex.count}題）
                          </option>
                        ))}
                      </select>
                    )}
                    {/* 未分類題目提示 */}
                    {qbNullCount > 0 && qbAllExams.length > 0 && (
                      <div className="text-xs text-amber-600 mt-1">⚠️ 另有 {qbNullCount} 題未分類題目（無來源標籤），不會顯示在練習中。請管理員到後台設定。</div>
                    )}
                  </div>
                )}

                {/* 層三：每次練習題數 */}
                {qbSelectedBookId && qbAllExams.length > 0 && (
                  <div className="space-y-2">
                    <label className="text-sm font-semibold text-foreground">🎯 每次練習題數</label>
                    <div className="flex items-center gap-2">
                      {([10, 20, 30] as const).map(n => (
                        <button
                          key={n}
                          onClick={() => setQbPracticeCount(n)}
                          className={`px-4 py-2 rounded-xl text-sm font-medium border transition-colors ${
                            qbPracticeCount === n
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'bg-background text-foreground border-border hover:bg-muted'
                          }`}
                        >{n} 題</button>
                      ))}
                      <button
                        onClick={() => setQbPracticeCount('all')}
                        className={`px-4 py-2 rounded-xl text-sm font-medium border transition-colors ${
                          qbPracticeCount === 'all'
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-background text-foreground border-border hover:bg-muted'
                        }`}
                      >全部</button>
                    </div>
                  </div>
                )}

                {/* 開始練習按鈕 */}
                {qbSelectedBookId && qbAllExams.length > 0 && (
                  <button
                    disabled={qbStarting}
                    onClick={async () => {
                      setQbStarting(true);
                      try {
                        const res = await qbQsQuery.refetch();
                        if (res.data && res.data.length > 0) {
                          const sliced = qbPracticeCount === 'all'
                            ? res.data
                            : res.data.slice(0, qbPracticeCount as number);
                          setQbPracticeQuestions(sliced);
                          setQbCurrentIdx(0);
                          setQbSelectedOption(null);
                          setQbSubmitted(false);
                          setQbVariationMode(false);
                          setQbVariationQ(null);
                          setQbVariationSelected(null);
                          setQbVariationSubmitted(false);
                          setQbPracticeMode('practice');
                        } else {
                          toast.error('此題庫尚無已審核的題目');
                        }
                      } catch {
                        toast.error('載入題目失敗，請再試一次');
                      } finally {
                        setQbStarting(false);
                      }
                    }}
                    className="w-full bg-primary hover:bg-primary/90 disabled:opacity-50 text-primary-foreground font-semibold py-3 rounded-xl text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    {qbStarting ? <><Loader2 className="w-4 h-4 animate-spin" /> 載入中…</> : '🚀 開始練習'}
                  </button>
                )}
              </>
            ) : (
              /* 練習模式 */
              (() => {
                const optLabels = ['A', 'B', 'C', 'D', 'E'];
                const currentQ = qbPracticeQuestions[qbCurrentIdx];
                return (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          setQbPracticeMode('select');
                          setQbCurrentIdx(0);
                          setQbSelectedOption(null);
                          setQbSubmitted(false);
                          setQbPracticeQuestions([]);
                          setQbVariationMode(false);
                          setQbVariationQ(null);
                          setQbVariationSelected(null);
                          setQbVariationSubmitted(false);
                          // 不重置年度和考試類別，方便繼續練習
                        }}
                        className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
                      >
                        <ChevronDown className="w-3 h-3 rotate-90" />返回選擇
                      </button>
                      <span className="text-sm font-semibold text-foreground">第 {qbCurrentIdx + 1} / {qbPracticeQuestions.length} 題</span>
                    </div>
                    {!currentQ ? (
                      <div className="text-center py-12 text-muted-foreground">載入中...</div>
                    ) : (
                      <div className="border border-border rounded-2xl p-4 bg-card space-y-3">
                        {/* 來源標記：選「全部」或「未分類」時顯示 sourceLabel，否則只顯示第幾題 */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          {qbSelectedCategory?.sourceLabel === null && currentQ.sourceLabel && (
                            <span className="inline-flex items-center gap-1 text-xs bg-amber-100 text-amber-700 px-2.5 py-1 rounded-full font-medium">
                              📌 {currentQ.sourceLabel}
                            </span>
                          )}
                          {currentQ.questionNo && (
                            <span className="inline-flex items-center text-xs bg-blue-100 text-blue-700 px-2.5 py-1 rounded-full font-medium">
                              第 {currentQ.questionNo} 題
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-medium text-foreground whitespace-pre-wrap leading-relaxed">
                          {currentQ.question}
                        </p>
                        {currentQ.shuffledOptions && (
                          <div className="space-y-2">
                            {currentQ.shuffledOptions.map((opt: string, i: number) => {
                              const isSelected = qbSelectedOption === i;
                              const isCorrect = i === currentQ.shuffledCorrectIndex;
                              let cls = 'w-full text-left border rounded-xl px-3 py-2.5 text-sm transition-colors ';
                              if (qbSubmitted) {
                                cls += isCorrect
                                  ? 'bg-green-50 border-green-400 text-green-800 font-medium'
                                  : isSelected
                                    ? 'bg-red-50 border-red-300 text-red-700'
                                    : 'bg-muted border-border text-muted-foreground';
                              } else {
                                cls += isSelected
                                  ? 'bg-primary/10 border-primary text-primary'
                                  : 'bg-muted border-border hover:bg-accent cursor-pointer';
                              }
                              return (
                                <button key={i} className={cls} disabled={qbSubmitted} onClick={() => setQbSelectedOption(i)}>
                                  <span className="font-semibold mr-2">{optLabels[i]}.</span>{opt}
                                  {qbSubmitted && isCorrect && <span className="ml-2 text-green-600">✔</span>}
                                  {qbSubmitted && isSelected && !isCorrect && <span className="ml-2 text-red-500">✖</span>}
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {!qbSubmitted && (
                          <button
                            onClick={() => setQbSubmitted(true)}
                            disabled={qbSelectedOption === null}
                            className="w-full bg-primary text-primary-foreground py-2.5 rounded-xl text-sm font-medium hover:bg-primary/90 disabled:opacity-50"
                          >提交答案</button>
                        )}
                        {qbSubmitted && currentQ.explanation && (
                          <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-800">
                            <span className="font-semibold">💡 解析：</span>
                            <span className="whitespace-pre-wrap">{currentQ.explanation}</span>
                          </div>
                        )}

                        {/* AI 變化題區塊 */}
                        {qbSubmitted && !qbVariationMode && aiVariationEnabled && (
                          <button
                            onClick={() => {
                              setQbVariationMode(true);
                              setQbVariationQ(null);
                              setQbVariationSelected(null);
                              setQbVariationSubmitted(false);
                              setQbVariationLoading(true);
                              qbGenerateVariation.mutate({ questionId: currentQ.id });
                            }}
                            disabled={qbVariationLoading}
                            className="w-full bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white py-2.5 rounded-xl text-sm font-medium flex items-center justify-center gap-2 transition-colors"
                          >
                            {qbVariationLoading ? <><span className="animate-spin">⟳</span> AI 出題中…</> : '🔄 出一道 AI 變化題'}
                          </button>
                        )}

                        {/* 變化題顯示區 */}
                        {qbSubmitted && qbVariationMode && (
                          <div className="border border-purple-200 rounded-2xl p-4 bg-purple-50 space-y-3">
                            <div className="flex items-center gap-2">
                              <span className="text-xs bg-purple-200 text-purple-800 px-2.5 py-1 rounded-full font-medium">🔄 AI 變化題</span>
                            </div>
                            {qbVariationLoading || !qbVariationQ ? (
                              <div className="flex items-center gap-2 text-sm text-purple-700 py-4 justify-center">
                                <span className="animate-spin text-lg">⟳</span> AI 正在出題中…
                              </div>
                            ) : (
                              <>
                                <p className="text-sm font-medium text-foreground whitespace-pre-wrap leading-relaxed">
                                  {qbVariationQ.question}
                                </p>
                                <div className="space-y-2">
                                  {qbVariationQ.options.map((opt: string, i: number) => {
                                    const isSelected = qbVariationSelected === i;
                                    const isCorrect = i === qbVariationQ!.correctIndex;
                                    let cls = 'w-full text-left border rounded-xl px-3 py-2.5 text-sm transition-colors ';
                                    if (qbVariationSubmitted) {
                                      cls += isCorrect
                                        ? 'bg-green-50 border-green-400 text-green-800 font-medium'
                                        : isSelected
                                          ? 'bg-red-50 border-red-300 text-red-700'
                                          : 'bg-muted border-border text-muted-foreground';
                                    } else {
                                      cls += isSelected
                                        ? 'bg-purple-100 border-purple-400 text-purple-900'
                                        : 'bg-white border-border hover:bg-purple-50 cursor-pointer';
                                    }
                                    return (
                                      <button key={i} className={cls} disabled={qbVariationSubmitted} onClick={() => setQbVariationSelected(i)}>
                                        <span className="font-semibold mr-2">{['A','B','C','D'][i]}.</span>{opt}
                                        {qbVariationSubmitted && isCorrect && <span className="ml-2 text-green-600">✔</span>}
                                        {qbVariationSubmitted && isSelected && !isCorrect && <span className="ml-2 text-red-500">✖</span>}
                                      </button>
                                    );
                                  })}
                                </div>
                                {!qbVariationSubmitted && (
                                  <button
                                    onClick={() => setQbVariationSubmitted(true)}
                                    disabled={qbVariationSelected === null}
                                    className="w-full bg-purple-600 text-white py-2.5 rounded-xl text-sm font-medium hover:bg-purple-700 disabled:opacity-50"
                                  >提交答案</button>
                                )}
                                {qbVariationSubmitted && qbVariationQ.explanation && (
                                  <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-800">
                                    <span className="font-semibold">💡 解析：</span>
                                    <span className="whitespace-pre-wrap">{qbVariationQ.explanation}</span>
                                  </div>
                                )}
                                {qbVariationSubmitted && (
                                  <div className="flex gap-2">
                                    <button
                                      onClick={() => {
                                        // 再出一道變化題
                                        setQbVariationQ(null);
                                        setQbVariationSelected(null);
                                        setQbVariationSubmitted(false);
                                        setQbVariationLoading(true);
                                        qbGenerateVariation.mutate({ questionId: currentQ.id });
                                      }}
                                      className="flex-1 bg-purple-100 text-purple-800 py-2.5 rounded-xl text-sm font-medium hover:bg-purple-200 border border-purple-300"
                                    >🔄 再出一道變化題</button>
                                    <button
                                      onClick={() => {
                                        // 繼續下一道考古題
                                        setQbVariationMode(false);
                                        setQbVariationQ(null);
                                        if (qbCurrentIdx < qbPracticeQuestions.length - 1) {
                                          setQbCurrentIdx(i => i + 1);
                                          setQbSelectedOption(null);
                                          setQbSubmitted(false);
                                        } else {
                                          toast.success('🎉 練習完成！');
                                          setQbPracticeMode('select');
                                          setQbCurrentIdx(0);
                                          setQbSelectedOption(null);
                                          setQbSubmitted(false);
                                          setQbPracticeQuestions([]);
                                        }
                                      }}
                                      className="flex-1 bg-muted text-foreground py-2.5 rounded-xl text-sm font-medium hover:bg-muted/80 border border-border"
                                    >
                                      {qbCurrentIdx < qbPracticeQuestions.length - 1 ? '繼續下一道 →' : '完成練習 🎉'}
                                    </button>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        )}

                        {qbSubmitted && !qbVariationMode && (
                          <button
                            onClick={() => {
                              setQbVariationMode(false);
                              if (qbCurrentIdx < qbPracticeQuestions.length - 1) {
                                setQbCurrentIdx(i => i + 1);
                                setQbSelectedOption(null);
                                setQbSubmitted(false);
                              } else {
                                toast.success('🎉 練習完成！');
                                setQbPracticeMode('select');
                                setQbCurrentIdx(0);
                                setQbSelectedOption(null);
                                setQbSubmitted(false);
                                setQbPracticeQuestions([]);
                              }
                            }}
                            className="w-full bg-muted text-foreground py-2.5 rounded-xl text-sm font-medium hover:bg-muted/80 border border-border"
                          >
                            {qbCurrentIdx < qbPracticeQuestions.length - 1 ? '下一題 →' : '完成練習 🎉'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()
            )}
          </div>
        )}
        {/* ── 我的錯題本 ── */}
        {sourceMode === 'wrongbook' && (
          <div className="space-y-4">
            {/* 工具列 */}
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-sm font-medium text-foreground">
                {wrongBookLoading ? '載入中...' : `共 ${wrongBookItems.length} 題待複習`}
              </span>
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
                <input
                  type="checkbox"
                  className="rounded"
                  checked={wrongBookIncludeResolved}
                  onChange={e => setWrongBookIncludeResolved(e.target.checked)}
                />
                顯示已掌握的題目
              </label>
              <div className="flex-1" />
              {!wrongBookSelectMode ? (
                <>
                  <button
                    className="text-xs px-3 py-1 rounded-lg border border-border text-muted-foreground hover:bg-muted transition-colors"
                    onClick={() => { setWrongBookSelectMode(true); setWrongBookSelected(new Set()); }}
                  >☑️ 批次移除</button>
                  {wrongBookItems.length > 0 && (
                    <button
                      className="text-xs px-3 py-1 rounded-lg border border-red-300 text-red-600 hover:bg-red-50 transition-colors"
                      onClick={() => {
                        if (confirm(`確定要清除全部 ${wrongBookItems.length} 題錯題？此操作不可復原。`))
                          clearAllWrongMutation.mutate();
                      }}
                      disabled={clearAllWrongMutation.isPending}
                    >🗑️ 一鍵清除</button>
                  )}
                </>
              ) : (
                <>
                  <button
                    className="text-xs px-3 py-1 rounded-lg border border-border text-muted-foreground hover:bg-muted transition-colors"
                    onClick={() => {
                      if (wrongBookSelected.size === wrongBookItems.length) setWrongBookSelected(new Set());
                      else setWrongBookSelected(new Set(wrongBookItems.map((i: any) => i.id)));
                    }}
                  >{wrongBookSelected.size === wrongBookItems.length ? '取消全選' : '全選'}</button>
                  <button
                    className="text-xs px-3 py-1 rounded-lg bg-red-600 text-white hover:bg-red-700 transition-colors disabled:opacity-50"
                    disabled={wrongBookSelected.size === 0 || batchDeleteWrongMutation.isPending}
                    onClick={() => {
                      if (confirm(`確定要移除選取的 ${wrongBookSelected.size} 題錯題？`))
                        batchDeleteWrongMutation.mutate({ ids: Array.from(wrongBookSelected) });
                    }}
                  >移除選取 ({wrongBookSelected.size})</button>
                  <button
                    className="text-xs px-3 py-1 rounded-lg border border-border text-muted-foreground hover:bg-muted transition-colors"
                    onClick={() => { setWrongBookSelectMode(false); setWrongBookSelected(new Set()); }}
                  >取消</button>
                </>
              )}
            </div>

            {wrongBookLoading ? (
              <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
            ) : wrongBookItems.length === 0 ? (
              <div className="text-center py-16 text-muted-foreground">
                <span className="text-5xl block mb-4">📌</span>
                <p className="font-medium mb-1">錯題本是空的</p>
                <p className="text-xs">在練習題中點「加入錯題本」，答錯的題目會出現在這裡</p>
              </div>
            ) : (
              <div className="space-y-4">
                {wrongBookItems.map((item, idx) => {
                  const isResolved = item.isResolved === 1 || wrongBookResolved[item.questionId];
                  const srcLabel = (item as any).chapterName ?? (
                    item.sourceType === 'exam_set' ? '老師精選題' : item.sourceType === 'real_exam' ? '精選模擬題' : '書本練習題'
                  );
                  const srcColor = 'bg-indigo-100 text-indigo-700';
                  const isChecked = wrongBookSelected.has(item.id);
                  return (
                    <div key={item.id} className={`border rounded-2xl p-4 space-y-3 transition-opacity ${
                      isResolved ? 'border-border/40 opacity-60 bg-muted/30' : isChecked ? 'border-red-300 bg-red-50/30' : 'border-border bg-card'
                    }`}>
                      {/* 標頭 */}
                      <div className="flex items-start gap-2 flex-wrap">
                        {wrongBookSelectMode && (
                          <input
                            type="checkbox"
                            className="mt-0.5 rounded cursor-pointer"
                            checked={isChecked}
                            onChange={e => {
                              setWrongBookSelected(prev => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(item.id); else next.delete(item.id);
                                return next;
                              });
                            }}
                          />
                        )}
                        <span className="text-xs text-muted-foreground font-medium mt-0.5">#{idx + 1}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${srcColor}`}>{srcLabel}</span>
                        {isResolved && (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-medium">✓ 已掌握</span>
                        )}
                        <span className="ml-auto text-xs text-muted-foreground">答錯 {item.wrongCount} 次</span>
                      </div>

                      {/* 題目文字 */}
                      <p className="text-sm font-medium text-foreground leading-relaxed">
                        {item.questionText || '（題目內容未記錄）'}
                      </p>

                      {/* 選項（若有存入） */}
                      {(() => {
                        let opts: { label: string; text: string }[] | null = null;
                        try { opts = item.options ? (typeof item.options === 'string' ? JSON.parse(item.options) : item.options as { label: string; text: string }[]) : null; } catch {}
                        const wbKey = `wb-${item.id}`;
                        const isWbRevealed = revealed[wbKey];
                        const selectedWbAns = answers[wbKey];
                        if (!opts || opts.length === 0) return null;
                        return (
                          <div className="space-y-1.5">
                            {opts.map((opt, optIdx) => {
                              const isSelected = selectedWbAns === opt.label;
                              const isCorrect = opt.label === item.correctAnswer;
                              const wasWrong = opt.label === item.userAnswer && item.userAnswer !== item.correctAnswer;
                              let btnClass = "w-full text-left px-3 py-2 rounded-lg border text-sm transition-colors ";
                              if (isWbRevealed) {
                                btnClass += isCorrect ? "bg-green-50 border-green-400 text-green-800 font-medium" : isSelected && !isCorrect ? "bg-red-50 border-red-300 text-red-700" : "border-border text-muted-foreground";
                              } else {
                                btnClass += isSelected ? "bg-primary/10 border-primary text-primary" : "border-border hover:bg-muted";
                              }
                              return (
                                <button key={optIdx} className={btnClass}
                                  onClick={() => { if (!isWbRevealed) { setAnswers(p => ({ ...p, [wbKey]: opt.label })); setRevealed(p => ({ ...p, [wbKey]: true })); } }}
                                  disabled={isWbRevealed}>
                                  <span className="font-medium mr-2">{opt.label}.</span>
                                  {opt.text.replace(/^[A-Da-d][.、．]\s*/, '')}
                                  {isWbRevealed && isCorrect && <span className="ml-2 text-green-600">✓ 正確</span>}
                                  {!isWbRevealed && wasWrong && <span className="ml-2 text-xs text-red-400">(上次選此)</span>}
                                </button>
                              );
                            })}
                            {!isWbRevealed && (
                              <button className="text-xs text-primary underline mt-1" onClick={() => setRevealed(p => ({ ...p, [wbKey]: true }))}>直接查看答案</button>
                            )}
                          </div>
                        );
                      })()}

                      {/* 正確答案（無選項時顯示） */}
                      {item.correctAnswer && !(item.options && (typeof item.options === 'string' ? (() => { try { return JSON.parse(item.options as string); } catch { return []; } })() : item.options as unknown[]).length > 0) && (
                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-muted-foreground">正確答案：</span>
                          <span className="font-semibold text-green-700 bg-green-50 border border-green-200 px-2 py-0.5 rounded">{item.correctAnswer}</span>
                        </div>
                      )}
                      {/* 上次作答（有選項時顯示） */}
                      {item.userAnswer && item.userAnswer !== item.correctAnswer && (
                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-muted-foreground">上次答錯：</span>
                          <span className="font-semibold text-red-600 bg-red-50 border border-red-200 px-2 py-0.5 rounded">{item.userAnswer}</span>
                        </div>
                      )}

                      {/* 按鈕列 */}
                      <div className="pt-1 border-t border-border/50 flex flex-wrap gap-2">
                        {/* 存到筆記本按鈕 */}
                        <button
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                            savedToNotes[item.id]
                              ? 'bg-blue-50 text-blue-600 border-blue-300'
                              : 'border-border text-muted-foreground hover:bg-muted'
                          }`}
                          onClick={() => {
                            if (savedToNotes[item.id]) return;
                            saveToNotesMutation.mutate({
                              _wrongBookId: item.id,
                              bookId: item.bookId ?? bookId,
                              subjectName: subjectName,
                              folderName: '智能練題',
                              title: item.questionText?.slice(0, 30) ?? '錯題筆記',
                              question: item.questionText ?? undefined,
                              content: (() => {
                                const srcLbl = item.sourceType === 'exam_set' ? '老師精選題' : item.sourceType === 'real_exam' ? '精選模擬題' : '書本練習題';
                                let opts: { label: string; text: string }[] | null = null;
                                try { opts = item.options ? (typeof item.options === 'string' ? JSON.parse(item.options as string) : item.options as { label: string; text: string }[]) : null; } catch {}
                                let optsText = '';
                                if (opts && opts.length > 0) {
                                  optsText = '\n\n選項：\n' + opts.map(o => {
                                    const isCorrect = o.label === item.correctAnswer;
                                    const wasWrong = o.label === item.userAnswer && item.userAnswer !== item.correctAnswer;
                                    return `${o.label}. ${o.text.replace(/^[A-Da-d][.、．]\s*/, '')}${isCorrect ? ' ✓ 正確答案' : ''}${wasWrong ? ' ✗ 我的答案' : ''}`;
                                  }).join('\n');
                                }
                                return `來源：${srcLbl}　答錯 ${item.wrongCount} 次\n正確答案：${item.correctAnswer ?? '未記錄'}${item.userAnswer && item.userAnswer !== item.correctAnswer ? `　我的答案：${item.userAnswer}` : ''}${optsText}`;
                              })(),
                            } as any);
                          }}
                          disabled={savedToNotes[item.id] || saveToNotesMutation.isPending}
                        >
                          📝 {savedToNotes[item.id] ? '已存入筆記本' : '存入筆記本'}
                        </button>
                        {/* 已掌握按鈕 */}
                        {!isResolved && (
                          <button
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 transition-colors"
                            onClick={() => resolveWrongBookMutation.mutate({ questionId: item.questionId, sourceType: item.sourceType as 'exam_set' | 'real_exam' | 'ai_exam' })}
                            disabled={resolveWrongBookMutation.isPending}
                          >
                            ✓ 已掌握，從錯題本移除
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── 章節瀏覽 Tab ─────────────────────────────────────────────────────────────
// 分割畫面 Tab—左側章節目錄+PDF、右側 AI 問答（可拖拉調整寬度、支援貼圖）
function ChaptersTab({ bookId: initialBookId, pdfUrl: initialPdfUrl, onAskAboutChapter, fontSize = 14, externalMessages, onMessagesChange, externalSessionId, onSessionIdChange, subjectId, externalJumpPage, onJumpConsumed, onSwitchToSolveTab }: {
  bookId: number;
  pdfUrl?: string | null;
  onAskAboutChapter: (chapterId: number, chapterTitle: string) => void;
  fontSize?: number;
  externalMessages?: Message[];
  onMessagesChange?: (msgs: Message[] | ((prev: Message[]) => Message[])) => void;
  externalSessionId?: number;
  onSessionIdChange?: (id: number | undefined) => void;
  subjectId?: number;
  externalJumpPage?: number;
  onJumpConsumed?: () => void;
  onSwitchToSolveTab?: (sessionId: number, solveBookId: number, questionId?: number) => void;
}) {
  const isTouchDevice = useIsTouchDevice(); // 偵測觸控裝置（iPad/平板）
  const { openNotepad, isOpen: isNotepadOpen, payload: notepadPayload } = useFloatingNotepad();
  // 書本選擇器：若有 subjectId 則只取該類科的公開書本，否則取得所有公開書本
  const { data: allBooks = [], isLoading: booksLoading } = trpc.tutorPublic.getAllPublicBooks.useQuery(
    subjectId ? { subjectId } : undefined
  );
  // 目前選中的書本（預設為父層傳入的 bookId）
  const [selectedBookId, setSelectedBookId] = useState<number>(initialBookId);
  const [showBookPicker, setShowBookPicker] = useState(false);
  // 取得選中書本的詳細資料（pdfUrl）
  const selectedBook = allBooks.find(b => b.id === selectedBookId);
  const bookId = selectedBookId;
  const pdfUrl = selectedBook?.pdfUrl ?? initialPdfUrl;

  const [currentPage, setCurrentPage] = useState(1);
  const [pageInputValue, setPageInputValue] = useState("1"); // 頁碼輸入框的顯示値（分離變數與顯示）
  const [showSidebar, setShowSidebar] = useState(true);
  // 電腦版預設開啟 AI 問答面板，iPad/觸控裝置預設關閉
  const [showChat, setShowChat] = useState(() => !('ontouchstart' in window || navigator.maxTouchPoints > 1));
  // 比例模式: '1:1' | '3:7' | '7:3'
  const [splitRatio, setSplitRatio] = useState<'1:1' | '3:7' | '7:3'>('1:1');
  // 若父層傳入外部 messages，使用外部（切換 Tab 不清空）；否則退回本地 state
  const [localChatMessages, setLocalChatMessages] = useState<Message[]>([]);
  const chatMessages = externalMessages ?? localChatMessages;
  const setChatMessages = (onMessagesChange ?? setLocalChatMessages) as React.Dispatch<React.SetStateAction<Message[]>>;
  const [chatInput, setChatInput] = useState("");
  const [localChatSessionId, setLocalChatSessionId] = useState<number | undefined>();
  const chatSessionId = externalSessionId ?? localChatSessionId;
  const setChatSessionId = (val: number | undefined) => {
    if (onSessionIdChange) onSessionIdChange(val);
    else setLocalChatSessionId(val);
  };
  const [isAsking, setIsAsking] = useState(false);
  // isAskingRef 用於同步防止 Android 觸控重複觸發（state 更新是非同步的）
  const isAskingRef = useRef(false);
  const [selectedChapterId, setSelectedChapterId] = useState<number | undefined>();
  const [selectedChapterTitle, setSelectedChapterTitle] = useState<string | undefined>();
  const [splitPendingImages, setSplitPendingImages] = useState<string[]>([]);
  const [pageFullText, setPageFullText] = useState<string | null>(null);
  const [isFetchingPageText, setIsFetchingPageText] = useState(false);
  const [showPageTextDialog, setShowPageTextDialog] = useState(false);
  const pageTextLayerRef = useRef<HTMLDivElement>(null);
  const [pageTextSelection, setPageTextSelection] = useState("");
  const { data: externalSearchButtons } = trpc.externalSearch.getButtons.useQuery();
  const [pdfScale, setPdfScale] = useState<number>(1.0);
  // 螢光筆
  const [highlightMode, setHighlightMode] = useState(false);
  const [isPanMode, setIsPanMode] = useState(false); // 拖曳模式：canvas 穿透，可拖曳 PDF
  const [highlightColor, setHighlightColor] = useState("#FFFF00");
  const [annotationMode, setAnnotationMode] = useState<"highlighter" | "pen" | "eraser" | "line" | "rect" | "ellipse" | "sticky">("highlighter");
  const [stickyNoteColor, setStickyNoteColor] = useState("#FFFF99");
  const [showExtraTools, setShowExtraTools] = useState(false);
  const [penColor, setPenColor] = useState("#FF0000");
  const [penLineWidth, setPenLineWidth] = useState<number>(() => {
    const saved = localStorage.getItem('ibrain_pen_line_width');
    return saved ? parseFloat(saved) : 2.5; // 預設標準
  });
  const [eraserSize, setEraserSize] = useState(30);
  // 顏色橡皮擦：null = 擦除全部，字串 = 只擦該顏色
  const [eraserColor, setEraserColor] = useState<string | null>(null);
  // Undo stack：儲存每次筆劃前的 highlights 快照
  const undoStackRef = React.useRef<Record<number, HighlightMark[]>[]>([]);
  // undoCount 跟蹤 stack 長度（用於觸發重新渲染）
  const [undoCount, setUndoCount] = useState(0);
  const [highlightLineWidth, setHighlightLineWidth] = useState<number>(() => {
    const saved = localStorage.getItem('ibrain_highlight_line_width');
    return saved ? parseFloat(saved) : 20; // 預設標準（20px）
  });
  const [isSavingHighlights, setIsSavingHighlights] = useState(false);

  // ChaptersTab 自己的 tutorTabToggles（不能使用父層的 isTabVisible）
  const { data: chaptersTabToggles } = trpc.featureToggles.getTutorTabToggles.useQuery(
    { bookId: bookId || undefined },
    { enabled: !!bookId, staleTime: 0, refetchOnMount: 'always' }
  );
  const isTabVisible = (key: string): boolean => chaptersTabToggles?.toggles?.[key] ?? true;

  // PDF 遮答案功能
  const [isMaskMode, setIsMaskMode] = useState(false); // 是否進入遮罩框選模式
  const [pageMasks, setPageMasks] = useState<Record<number, Array<{id: string; x: number; y: number; width: number; height: number}>>>({}); // 每頁的遮罩列表
  const [revealedMasks, setRevealedMasks] = useState<Set<string>>(new Set()); // 暫時揭開的遮罩 id
  // maskDrawingRef 和 pdfContainerRef 已移至 PdfViewer 內部的 MaskOverlayLayer 處理
  // 整理整章重點開關
  const [isChapterSummaryOpen, setIsChapterSummaryOpen] = useState(false);
  const [chapterSummaryContent, setChapterSummaryContent] = useState<string>('');
  const [isLoadingChapterSummary, setIsLoadingChapterSummary] = useState(false);

  // 右側 AI 問答區字體大小（12-16px，預設 14px）
  const [localFontSize, setLocalFontSize] = useState<number>(() => {
    const saved = localStorage.getItem("bookChatFontSize");
    return saved ? Math.min(18, Math.max(12, parseInt(saved))) : 14;
  });
  const handleFontSizeChange = (delta: number) => {
    setLocalFontSize(prev => {
      const next = Math.min(18, Math.max(12, prev + delta));
      localStorage.setItem("bookChatFontSize", String(next));
      return next;
    });
  };

  // ── PDF 圖片筆記（截圖畫板） ───────────────────────────────────────────────────────────────
  const utils = trpc.useUtils();

  // ── 記住上次閱讀頁數 ──────────────────────────────────────────────────────────────────────────
  const saveLastPageMutation = trpc.tutorChat.saveLastPage.useMutation();
  const { data: lastPageData } = trpc.tutorChat.getLastPage.useQuery(
    { bookId: bookId! },
    { enabled: !!bookId, staleTime: Infinity }
  );
  // 初次載入書本時，跳到上次閱讀頁數
  const lastPageRestoredRef = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (lastPageData?.lastPage && lastPageData.lastPage > 1 && lastPageRestoredRef.current !== bookId) {
      lastPageRestoredRef.current = bookId ?? null;
      setCurrentPage(lastPageData.lastPage);
      setPageInputValue(String(lastPageData.lastPage));
    }
  }, [lastPageData, bookId]);
  // 換頁時儲存（防抖 2 秒）
  const saveLastPageTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => {
    if (!bookId || currentPage < 1) return;
    if (saveLastPageTimerRef.current) clearTimeout(saveLastPageTimerRef.current);
    saveLastPageTimerRef.current = setTimeout(() => {
      saveLastPageMutation.mutate({ bookId, page: currentPage });
    }, 2000);
    return () => { if (saveLastPageTimerRef.current) clearTimeout(saveLastPageTimerRef.current); };
  }, [currentPage, bookId]);

  // ── 「這頁有考題嗎？」功能 ─────────────────────────────────────────────────────────────────────────────────────
  const [isLoadingQuiz, setIsLoadingQuiz] = React.useState(false);
  const [isLoadingChapterQuiz, setIsLoadingChapterQuiz] = React.useState(false);
  const generateExamPointsMutation = trpc.smartSolveStudent.generateExamPoints.useMutation();

  // 書本練習題格式轉換（smartBookReviewQuestions → QuizCard 格式）
  const convertBookQuizToQuizCard = (q: { id: number; question: string; options: unknown; correctIndex: number; hint: string | null; difficulty?: string | null; chapterId?: number }) => {
    const opts = Array.isArray(q.options) ? q.options as string[] : [];
    const letters = ['A', 'B', 'C', 'D'] as const;
    return {
      id: q.id,
      sessionId: null,
      questionText: q.question,
      optionA: opts[0] ?? null,
      optionB: opts[1] ?? null,
      optionC: opts[2] ?? null,
      optionD: opts[3] ?? null,
      correctAnswer: letters[q.correctIndex] ?? null,
      explanation: q.hint ?? null,
      pdfPage: null,
      sourceTag: '書本練習題',
      sourceYear: null,
      sourceSchool: null,
      questionType: null,
      sortOrder: null,
    };
  };

  // 「本章有考題？」優先查書本練習題
  const handleFetchBookChapterQuiz = async () => {
    if (!bookId || !selectedChapterId || isLoadingChapterQuiz) return;
    setIsLoadingChapterQuiz(true);
    const userMsg = `本章有考題嗎？`;
    setChatMessages(prev => [...prev,
      { role: 'user', content: userMsg, createdAt: Date.now() },
      { role: 'assistant', content: '__loading__', createdAt: Date.now() }
    ]);
    try {
      const result = await utils.smartBookAdmin.getChapterQuizzes.fetch({ chapterId: selectedChapterId, limit: 20 });
      if (result.total > 0) {
        const converted = result.questions.map(convertBookQuizToQuizCard);
        setChatMessages(prev => prev.filter(m => m.content !== '__loading__').concat({
          role: 'assistant',
          content: `找到本章「${selectedChapterTitle || ''}」的書本練習題，共 ${result.total} 道，直接作答！`,
          quizData: {
            questions: converted,
            totalCount: result.total,
            sessionTitle: selectedChapterTitle ?? null,
            solveBookId: null,
            sessionId: null,
            matchMethod: 'chapter',
            solveBookTitle: '書本練習題',
          },
          createdAt: Date.now(),
        }));
      } else {
        // 書本練習題沒有，fallback 到原本的解題書邏輯
        setIsLoadingChapterQuiz(false);
        handleFetchPageQuiz('chapter');
        return;
      }
    } catch {
      // 查詢失敗，fallback 到原本邏輯
      setIsLoadingChapterQuiz(false);
      handleFetchPageQuiz('chapter');
      return;
    } finally {
      setIsLoadingChapterQuiz(false);
    }
  };

  // 「關鍵字找考題」優先查書本練習題
  const handleBookKeywordSearch = async (keywords: string[]) => {
    if (!bookId) return;
    try {
      const result = await utils.smartBookAdmin.searchQuizByKeyword.fetch({
        bookId,
        keyword: keywords[0] ?? '',
        limit: 20,
      });
      if (result.total > 0) {
        const converted = result.questions.map(convertBookQuizToQuizCard);
        return { found: true, questions: converted, total: result.total };
      }
    } catch { /* fallback */ }
    return { found: false, questions: [], total: 0 };
  };

  const handleFetchPageQuiz = async (mode: 'page' | 'chapter' = 'page') => {
    if (!bookId) return;
    if (mode === 'page' && isLoadingQuiz) return;
    if (mode === 'chapter' && isLoadingChapterQuiz) return;
    if (mode === 'page') setIsLoadingQuiz(true);
    else setIsLoadingChapterQuiz(true);
    const userMsg = mode === 'page'
      ? `這頁（第 ${currentPage} 頁）有考題嗎？`
      : `本章有考題嗎？`;
    setChatMessages(prev => [...prev,
      { role: 'user', content: userMsg, createdAt: Date.now() },
      { role: 'assistant', content: '__loading__', createdAt: Date.now() }
    ]);
    try {
      // 第一步：先查總題數
      const countResult = await utils.smartSolveStudent.getQuestionsForPage.fetch({
        smartBookId: bookId,
        page: currentPage,
        limit: 1,
        searchMode: mode,
      });
      if (countResult.totalCount === 0) {
        // 找不到考題：先顯示資訊訊息，再後台呼叫 AI 生成考點
        const noQuizTitle = countResult.sessionTitle
          ? `「${countResult.sessionTitle}」這章節目前尚無關聯考題，正在為你分析可能考點…`
          : `這頁目前尚無關聯考題，正在為你分析可能考點…`;
        setChatMessages(prev => prev.filter(m => m.content !== '__loading__').concat({
          role: 'assistant',
          content: noQuizTitle,
          quizData: { ...countResult, questions: [], searchMode: mode },
          createdAt: Date.now(),
        }));
        // 後台呼叫 AI 生成考點
        try {
          const chapterTitle = selectedChapterTitle ?? countResult.sessionTitle ?? '';
          const examPointsResult = await generateExamPointsMutation.mutateAsync({
            chapterTitle,
            pageContent: pageFullText ?? undefined,
            bookTitle: selectedBook?.title ?? undefined,
          });
          if (examPointsResult.examPoints.length > 0) {
            setChatMessages(prev => prev.map(m =>
              m.content === noQuizTitle
                ? {
                    ...m,
                    content: countResult.sessionTitle
                      ? `「${countResult.sessionTitle}」這章節目前尚無關聯考題，以下是可能的考點：`
                      : `這頁目前尚無關聯考題，以下是可能的考點：`,
                    quizData: { ...countResult, questions: [], searchMode: mode, examPoints: examPointsResult.examPoints },
                  }
                : m
            ));
          } else {
            setChatMessages(prev => prev.map(m =>
              m.content === noQuizTitle
                ? { ...m, content: countResult.sessionTitle ? `「${countResult.sessionTitle}」這章節目前尚無關聯考題，可先學習本頁重點內容。` : `這頁目前尚無關聯考題，可先學習本頁重點內容。` }
                : m
            ));
          }
        } catch {
          // AI 生成考點失敗，保持原訊息不變
        }
      } else {
        const rangeLabel = mode === 'page' ? '這頁內容' : '本章內容';
        setChatMessages(prev => prev.filter(m => m.content !== '__loading__').concat({
          role: 'assistant',
          content: `找到與「${countResult.sessionTitle || rangeLabel}」相關的考題，共 ${countResult.totalCount} 道。要出幾題？`,
          quizData: { ...countResult, questions: [], pendingLimit: true, searchMode: mode },
          createdAt: Date.now(),
        }));
      }
    } catch (e) {
      setChatMessages(prev => prev.filter(m => m.content !== '__loading__'));
      toast.error('載入考題失敗，請稍後再試');
    } finally {
      if (mode === 'page') setIsLoadingQuiz(false);
      else setIsLoadingChapterQuiz(false);
    }
  };

  // ===== 自訂快捷按鈕 =====
  // 解析快捷按鈕開關（從 quickButtonConfig 讀取）
  const qbc = React.useMemo(() => {
    const raw = (selectedBook as any)?.quickButtonConfig;
    try { return typeof raw === 'string' ? (JSON.parse(raw) || {}) : (raw && typeof raw === 'object' ? raw : {}); } catch { return {}; }
  }, [selectedBook]);
  const isQuickBtnVisible = (key: string, defaultOn: boolean) => qbc[key] ?? defaultOn;

  // 自訂按鈕查詢
  const customBtnsQuery = trpc.quickButtons.list.useQuery(
    { bookId: bookId },
    { enabled: bookId > 0 }
  );
  const customQuickButtons = (customBtnsQuery.data ?? []).filter((b: any) => b.isEnabled !== 0);

  // ABCD 互動對話框 state
  const [abcdDialogBtn, setAbcdDialogBtn] = React.useState<any>(null); // 目前對話中的按鈕
  const [abcdQuestionNum, setAbcdQuestionNum] = React.useState('');
  const [abcdAnswer, setAbcdAnswer] = React.useState('');
  // 文字輸入對話框 state
  const [textDialogBtn, setTextDialogBtn] = React.useState<any>(null);
  const [textDialogInput, setTextDialogInput] = React.useState('');

  function handleCustomBtnClick(btn: any) {
    if (btn.inputType === 'abcd') {
      setAbcdDialogBtn(btn);
      setAbcdQuestionNum('');
      setAbcdAnswer('');
    } else if (btn.inputType === 'text') {
      setTextDialogBtn(btn);
      setTextDialogInput('');
    } else {
      // 直接發送（傳遞 customBtnId 以支援快取）
      sendCustomBtnPrompt(btn.promptTemplate, btn.id);
    }
  }

  function buildAbcdPrompt(template: string, questionNum: string, answer: string): string {
    // 其他選項：排除正確答案後的其他選項
    const allOptions = ['A', 'B', 'C', 'D'];
    const wrongOpts = allOptions.filter(o => o !== answer.toUpperCase());
    const wrongOptionsText = wrongOpts.length > 0 ? `以及為何 ${wrongOpts.join('、')} 是錯的？` : '';
    return template
      .replace(/\{questionNum\}/g, questionNum)
      .replace(/\{answer\}/g, answer)
      .replace(/\{wrongOptions\}/g, wrongOptionsText);
  }

  function buildTextPrompt(template: string, userInput: string): string {
    return template.replace(/\{userInput\}/g, userInput);
  }

  function sendCustomBtnPrompt(prompt: string, customBtnId?: number) {
    if (!prompt.trim()) return;
    setChatMessages(prev => [...prev,
      { role: 'user', content: prompt, createdAt: Date.now() },
      { role: 'assistant', content: '__loading__', createdAt: Date.now() }
    ]);
    const history = chatMessages.filter(m => m.content !== '__loading__').slice(-6).map(m => ({ role: m.role, content: m.content }));
    splitAskMutation.mutate({
      bookId,
      chapterId: selectedChapterId ?? undefined,
      question: prompt,
      history,
      currentPage,
      customBtnId,
    });
  }

  function handleAbcdConfirm() {
    if (!abcdQuestionNum || !abcdAnswer || !abcdDialogBtn) return;
    const prompt = buildAbcdPrompt(abcdDialogBtn.promptTemplate, abcdQuestionNum, abcdAnswer);
    setAbcdDialogBtn(null);
    sendCustomBtnPrompt(prompt);
  }

  function handleTextInputConfirm() {
    if (!textDialogInput.trim() || !textDialogBtn) return;
    const prompt = buildTextPrompt(textDialogBtn.promptTemplate, textDialogInput.trim());
    setTextDialogBtn(null);
    sendCustomBtnPrompt(prompt);
  }

  // 解析第＿題功能
  const [isSolveQuestionOpen, setIsSolveQuestionOpen] = React.useState(false);
  const [solveQuestionNumber, setSolveQuestionNumber] = React.useState('');
  const [isSolvingQuestion, setIsSolvingQuestion] = React.useState(false);

  // 關鍵字找考題功能
  const [isKeywordSearchOpen, setIsKeywordSearchOpen] = React.useState(false);
  const [keywordInput, setKeywordInput] = React.useState('');
  const [keywordImage, setKeywordImage] = React.useState<string | null>(null);  // base64
  const [keywordImageMime, setKeywordImageMime] = React.useState<string>('image/png');
  const [isExtractingKeywords, setIsExtractingKeywords] = React.useState(false);
  const [isLoadingKeywordQuiz, setIsLoadingKeywordQuiz] = React.useState(false);
  const keywordInputRef = React.useRef<HTMLInputElement>(null);

  const extractKeywordsFromImageMutation = trpc.smartSolveStudent.extractKeywordsFromImage.useMutation({
    onSuccess: (data) => {
      setIsExtractingKeywords(false);
      if (data.keywords.length > 0) {
        setKeywordInput(data.keywords.join('，'));
        toast.success(`AI 提取到 ${data.keywords.length} 個關鍵字：${data.keywords.join('、')}`);
      } else {
        toast.error('未能從圖片提取關鍵字，請手動輸入');
      }
    },
    onError: () => { setIsExtractingKeywords(false); toast.error('AI 提取關鍵字失敗'); },
  });

  const handleKeywordImagePaste = React.useCallback((e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (!file) continue;
        compressImage(file, 1920, 0.8).then((dataUrl) => {
          const base64 = dataUrl.split(',')[1];
          setKeywordImage(dataUrl);
          setKeywordImageMime('image/jpeg');
          setIsExtractingKeywords(true);
          extractKeywordsFromImageMutation.mutate({ imageBase64: base64, mimeType: 'image/jpeg' });
        }).catch(() => {
          const reader = new FileReader();
          reader.onload = (ev) => {
            const dataUrl = ev.target?.result as string;
            const base64 = dataUrl.split(',')[1];
            setKeywordImage(dataUrl);
            setKeywordImageMime(item.type);
            setIsExtractingKeywords(true);
            extractKeywordsFromImageMutation.mutate({ imageBase64: base64, mimeType: item.type });
          };
          reader.readAsDataURL(file);
        });
        e.preventDefault();
        return;
      }
    }
  }, [extractKeywordsFromImageMutation]);

  const handleKeywordSearch = async () => {
    if (!bookId) return;
    const rawKeywords = keywordInput.trim();
    if (!rawKeywords) { toast.error('請輸入關鍵字'); return; }
    // 輸入超過 15 字且沒有逗號分隔，視為題目文字直接搜尋
    let keywords: string[];
    if (rawKeywords.length > 15 && !/[，、,]/.test(rawKeywords)) {
      // 長文字：直接用整段文字搜尋（server 端會比對題目文字）
      keywords = [rawKeywords];
    } else {
      keywords = rawKeywords.split(/[，、,]/).map(k => k.trim()).filter(k => k.length >= 2);
    }
    if (keywords.length === 0) { toast.error('關鍵字長度至少 2 個字'); return; }
    setIsLoadingKeywordQuiz(true);
    setIsKeywordSearchOpen(false);
    const userMsg = `🔍 關鍵字找考題：${keywords.join('、')}`;
    setChatMessages(prev => [...prev,
      { role: 'user', content: userMsg, createdAt: Date.now() },
      { role: 'assistant', content: '__loading__', createdAt: Date.now() }
    ]);
    try {
      // 優先查書本練習題
      const bookResult = await handleBookKeywordSearch(keywords);
      if (bookResult?.found && bookResult.questions.length > 0) {
        setChatMessages(prev => prev.filter(m => m.content !== '__loading__').concat({
          role: 'assistant',
          content: `找到與「${keywords.join('、')}」相關的書本練習題，共 ${bookResult.total} 道，直接作答！`,
          quizData: {
            questions: bookResult.questions,
            totalCount: bookResult.total,
            sessionTitle: null,
            solveBookId: null,
            sessionId: null,
            matchMethod: 'keyword',
            solveBookTitle: '書本練習題',
            keywordSearch: true,
            searchKeywords: keywords,
          },
          createdAt: Date.now(),
        }));
        return;
      }
      // fallback 到解題書邏輯
      const countResult = await utils.smartSolveStudent.searchQuestionsByKeyword.fetch({
        keywords,
        smartBookId: bookId,
        countOnly: true,
        limit: 1,
      });
      if (countResult.totalCount === 0) {
        setChatMessages(prev => prev.filter(m => m.content !== '__loading__').concat({
          role: 'assistant',
          content: `關鍵字「${keywords.join('、')}」目前尚無關聯考題。`,
          quizData: { ...countResult, questions: [], keywordSearch: true, searchKeywords: keywords },
          createdAt: Date.now(),
        }));
      } else {
        setChatMessages(prev => prev.filter(m => m.content !== '__loading__').concat({
          role: 'assistant',
          content: `找到與「${keywords.join('、')}」相關的考題，共 ${countResult.totalCount} 道。要出幾題？`,
          quizData: { ...countResult, questions: [], pendingLimit: true, keywordSearch: true, searchKeywords: keywords },
          createdAt: Date.now(),
        }));
      }
    } catch (e) {
      setChatMessages(prev => prev.filter(m => m.content !== '__loading__'));
      toast.error('搜尋考題失敗，請稍後再試');
    } finally {
      setIsLoadingKeywordQuiz(false);
      setKeywordInput('');
      setKeywordImage(null);
    }
  };

  // 選擇出題數後，實際取得隨機考題
  const handleSelectQuizLimit = async (msgIdx: number, limit: number) => {
    if (!bookId) return;
    const targetMsg = chatMessages[msgIdx];
    if (!targetMsg?.quizData) return;
    // 更新該訊息為 loading 狀態
    setChatMessages(prev => prev.map((m, i) => i === msgIdx
      ? { ...m, content: `正在隨機抽取 ${limit} 道考題…`, quizData: { ...m.quizData!, pendingLimit: false, questions: [] } }
      : m
    ));
    try {
      const isKeyword = (targetMsg.quizData as any)?.keywordSearch;
      const searchKeywords = (targetMsg.quizData as any)?.searchKeywords as string[] | undefined;
      let result;
      if (isKeyword && searchKeywords && searchKeywords.length > 0) {
        // 關鍵字搜尋模式
        result = await utils.smartSolveStudent.searchQuestionsByKeyword.fetch({
          keywords: searchKeywords,
          smartBookId: bookId,
          limit,
        });
      } else {
        // 頁碼/章節搜尋模式
        const searchMode = (targetMsg.quizData as any)?.searchMode ?? 'chapter';
        result = await utils.smartSolveStudent.getQuestionsForPage.fetch({ smartBookId: bookId, page: currentPage, limit, searchMode });
      }
      setChatMessages(prev => prev.map((m, i) => i === msgIdx
        ? {
            ...m,
            content: result.questions.length > 0
              ? `我幫你從「${result.solveBookTitle || '解題書'}」隨機抽取了 ${result.questions.length} 道考題，可以直接作答！`
              : '載入考題失敗，請稍後再試。',
            quizData: { ...result, pendingLimit: false, keywordSearch: isKeyword, searchKeywords },
          }
        : m
      ));
    } catch (e) {
      setChatMessages(prev => prev.map((m, i) => i === msgIdx
        ? { ...m, content: '載入考題失敗，請稍後再試。', quizData: { ...m.quizData!, pendingLimit: false } }
        : m
      ));
      toast.error('載入考題失敗');
    }
  };
  const [pdfDrawingOpen, setPdfDrawingOpen] = useState(false); // 畫板覆蓋層是否開啟
  const [showDrawingCloseConfirm, setShowDrawingCloseConfirm] = useState(false); // X 按鈕確認關閉對話框
  const drawingSaveTriggerRef = React.useRef<(() => void) | null>(null); // 觸發 DrawingCanvas 內部儲存
  const [pdfDrawingKey, setPdfDrawingKey] = useState(0); // 每次開啟畫板時遞增，強制重新掛載
  const [pdfDrawingBg, setPdfDrawingBg] = useState<string | null>(null); // 畫板背景（PDF 底圖，非截圖）
  const [pdfDrawingInitialScreenshot, setPdfDrawingInitialScreenshot] = useState<string | null>(null); // 截圖貼入圖片物件（不作為背景底圖）
  const [pdfDrawingNoteId, setPdfDrawingNoteId] = useState<number | null>(null); // 當前編輯的筆記 ID（null = 新增）
  const [pdfDrawingJson, setPdfDrawingJson] = useState<string | undefined>(undefined); // 當前編輯的向量資料
  const [pdfDrawingPage, setPdfDrawingPage] = useState<number>(1); // 畫板對應的頁碼
  const [noteWinPos, setNoteWinPos] = useState<{ x: number; y: number }>(() => {
    const isTouchInit = 'ontouchstart' in window;
    if (isTouchInit) return { x: 8, y: 8 }; // iPad 浮動視窗，留邊距
    return { x: Math.max(20, Math.min(window.innerWidth - 640, 80)), y: Math.max(20, Math.min(window.innerHeight - 500, 60)) };
  });
  const [noteWinSize, setNoteWinSize] = useState<{ w: number; h: number }>(() => {
    const isTouchInit = 'ontouchstart' in window;
    if (isTouchInit) return { w: window.innerWidth - 16, h: window.innerHeight - 80 }; // iPad 浮動視窗，留空間給工具列
    const maxH = Math.max(400, window.innerHeight - 80);
    return { w: 620, h: Math.min(880, maxH) };
  }); // A4 比例（約 1:1.414）
  const noteWinDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const noteWinResizeRef = useRef<{ startX: number; startY: number; origW: number; origH: number } | null>(null);
  // iPad 筆記視窗層級：'base'=預設(9999) | 'front'=置前(10003) | 'back'=置後(9995)
  const [noteLayer, setNoteLayer] = useState<'base' | 'front' | 'back'>('base');
  const noteLayerZ = noteLayer === 'front' ? 10003 : noteLayer === 'back' ? 9995 : 9999;
  const pdfCanvasCaptureFnRef = React.useRef<(() => string | null) | null>(null); // PdfViewer 暴露的截圖函數
  const drawingCaptureFnRef = React.useRef<(() => string | null) | null>(null); // PdfViewer 暴露的「PDF+筆跡合併截圖」函數
  // 存到手稿對話框狀態
  const [saveToManuscriptDialog, setSaveToManuscriptDialog] = React.useState<{
    open: boolean;
    dataUrl: string;
    existingNotes: Array<{ id: number; title: string; pageNumber: number }>;
  } | null>(null);
  const [saveToManuscriptLoading, setSaveToManuscriptLoading] = React.useState(false);
  const [pdfDrawingAppendScreenshot, setPdfDrawingAppendScreenshot] = useState<string | null>(null); // 插入截圖到現有筆記最後一頁
  // 頁數已滿對話框狀態
  const [pageFullDialog, setPageFullDialog] = useState<{ open: boolean; screenshotUrl: string; existingNoteId: number } | null>(null);
  // 貼圖筆記浮動視窗（電腦端）
  const [pasteNoteOpen, setPasteNoteOpen] = useState(false);
  const [pasteNoteImages, setPasteNoteImages] = useState<string[]>([]); // base64 data URLs
  const [pasteNoteSaving, setPasteNoteSaving] = useState(false);
  const pasteNoteRef = React.useRef<HTMLDivElement>(null);
  const [pasteNotePos, setPasteNotePos] = React.useState({ x: 0, y: 64 }); // 浮動視窗位置
  const pasteNoteDragRef = React.useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  // 取得某書本所有有筆記的頁碼
  const { data: pdfNotePages = [], refetch: refetchPdfNotePages } = trpc.pdfImageNotes.getPagesWithNotes.useQuery(
    { bookId: bookId! },
    { enabled: !!bookId, staleTime: 0, refetchOnWindowFocus: true, refetchOnMount: true } // 刪除/儲存後立即重新查詢，確保浮動按鈕即時更新
  );

  // 取得當前頁的筆記列表
  const { data: pdfPageNotes = [], refetch: refetchPageNotes } = trpc.pdfImageNotes.getByPage.useQuery(
    { bookId: bookId!, pageNumber: currentPage },
    { enabled: !!bookId && pdfDrawingOpen, staleTime: 0 }
  );

  // 儲存圖片筆記 mutation
  const savePdfImageNoteMutation = trpc.pdfImageNotes.save.useMutation({
    onSuccess: (data) => {
      setPdfDrawingNoteId(data.id);
      utils.pdfImageNotes.getPagesWithNotes.invalidate();
      utils.pdfImageNotes.getByPage.invalidate();
      utils.pdfImageNotes.listByBook.invalidate(); // 確保智能手稿即時更新
      toast.success('筆記已儲存到智能筆記');
    },
    onError: () => toast.error('儲存失敗，請稍後再試'),
  });

  // 刪除圖片筆記 mutation
  const deletePdfImageNoteMutation = trpc.pdfImageNotes.delete.useMutation({
    onSuccess: () => {
      // 不帶 input 的 invalidate，確保所有 getPagesWithNotes 查詢都被清除
      utils.pdfImageNotes.getPagesWithNotes.invalidate();
      utils.pdfImageNotes.getByPage.invalidate();
      toast.success('筆記已刪除');
    },
    onError: () => toast.error('刪除失敗，請稍後再試'),
  });
  // 存到手稿：截取 PDF+筆跡合併圖，查詢是否已有同頁手稿，彈出覆蓋/另存對話框
  const handleSaveAnnotationToManuscript = React.useCallback(async () => {
    const numBid = parseInt(bookId ?? '0');
    if (!numBid) return;
    // 截取 PDF + 筆跡合併圖
    const dataUrl = drawingCaptureFnRef.current?.();
    if (!dataUrl) { toast.error('截圖失敗，請稍後再試'); return; }
    setSaveToManuscriptLoading(true);
    try {
      // 查詢目前頁已有的手稿
      const existing = await utils.pdfImageNotes.getByPage.fetch({ bookId: numBid, pageNumber: currentPage, source: 'book' });
      const annotationNotes = existing.filter((n: any) => !n.drawingJson); // 筆跡截圖存的手稿（無 drawingJson）
      setSaveToManuscriptDialog({
        open: true,
        dataUrl,
        existingNotes: annotationNotes.map((n: any) => ({ id: n.id, title: n.title ?? `第 ${n.pageNumber} 頁 手稿`, pageNumber: n.pageNumber })),
      });
    } catch {
      toast.error('查詢失敗，請稍後再試');
    } finally {
      setSaveToManuscriptLoading(false);
    }
  }, [bookId, currentPage, utils]);

  // OCR 辨識 mutation（貼上截圖選擇 OCR 時使用）
  // 注意：成功後的處理由 per-call onSuccess 負責（插入畫板），這裡只處理錯誤
  const ocrImageMutation = trpc.tutorChat.ocrImage.useMutation({
    onError: () => toast.error('OCR 辨識失敗'),
  });
  // 截圖並開啟畫板
  const openPdfDrawingCanvas = React.useCallback((capturedDataUrl: string) => {
    const numBid = parseInt(bookId ?? '0');
    if (!isTouchDevice && numBid) {
      // 電腦端：使用全域浮動筆記視窗
      if (isNotepadOpen && notepadPayload?.bookId === numBid && notepadPayload?.pageNumber === currentPage) {
        // 已開啟同一頁，插入新截圖到新頁
        openNotepad({
          bookId: numBid,
          pageNumber: currentPage,
          noteId: notepadPayload?.noteId ?? null,
          drawingJson: notepadPayload?.drawingJson,
          backgroundImageUrl: notepadPayload?.backgroundImageUrl,
          appendScreenshot: capturedDataUrl,
        });
        toast.success('第二張截圖已插入新頁！');
        return;
      }
      openNotepad({
        bookId: numBid,
        pageNumber: currentPage,
        noteId: null,
        initialScreenshot: capturedDataUrl,
      });
      return;
    }
    // iPad 端：保留原有本地畫板邏輯
    if (pdfDrawingOpen && pdfDrawingPage === currentPage) {
      setPdfDrawingAppendScreenshot(capturedDataUrl);
      toast.success('第二張截圖已插入新頁！');
      return;
    }
    setPdfDrawingBg(null);
    setPdfDrawingInitialScreenshot(capturedDataUrl);
    setPdfDrawingKey(k => k + 1); setPdfDrawingOpen(true);
    setPdfDrawingPage(currentPage);
    setPdfDrawingNoteId(null);
    setPdfDrawingJson(undefined);
    setPdfDrawingAppendScreenshot(null);
  }, [bookId, currentPage, isTouchDevice, isNotepadOpen, notepadPayload, openNotepad, pdfDrawingOpen, pdfDrawingPage]);

  // 儲存畫板內容（不關閉）
  const handlePdfDrawingSave = React.useCallback((imageDataUrl: string, pagesJson: string) => {
    if (!bookId) return;
    savePdfImageNoteMutation.mutate({
      bookId,
      pageNumber: pdfDrawingPage,
      imageDataUrl,
      drawingJson: pagesJson,
      overwriteId: pdfDrawingNoteId ?? undefined,
      chapterName: selectedChapterTitle ?? undefined,
      // 傳入原始 PDF 底圖：若是 data URL 則下傳 backgroundImageDataUrl（後端上傳 S3），若已是 S3 URL 則傳 backgroundImageUrl
      ...(pdfDrawingBg
        ? pdfDrawingBg.startsWith('data:')
          ? { backgroundImageDataUrl: pdfDrawingBg }
          : { backgroundImageUrl: pdfDrawingBg }
        : {}),
    });
    setPdfDrawingJson(pagesJson);
  }, [bookId, pdfDrawingPage, pdfDrawingNoteId, pdfDrawingBg, savePdfImageNoteMutation, selectedChapterTitle]);

  // 完成並關閉畫板
  const handlePdfDrawingClose = React.useCallback(() => {
    setPdfDrawingOpen(false);
    setPdfDrawingBg(null);
    setPdfDrawingInitialScreenshot(null); // 清空截圖圖片物件
    setPdfDrawingAppendScreenshot(null); // 清空 appendScreenshot，避免下次開啟時重複觸發
    setPdfDrawingNoteId(null);
    setPdfDrawingJson(undefined);
    // 強制重新取得有筆記的頁碼列表，確保按鈕狀態即時更新
    setTimeout(() => refetchPdfNotePages(), 300);
  }, [refetchPdfNotePages]);

  // iPad 開啟畫板時重置適合尺寸（非全螢幕，留邊距）
  React.useEffect(() => {
    if (pdfDrawingOpen && ('ontouchstart' in window || navigator.maxTouchPoints > 1)) {
      setNoteWinPos({ x: 8, y: 8 });
      setNoteWinSize({ w: window.innerWidth - 16, h: window.innerHeight - 80 });
    }
  }, [pdfDrawingOpen]);

  // iPad 螢幕旋轉時自動重設畫板尺寸
  React.useEffect(() => {
    if (!pdfDrawingOpen) return;
    const handleOrientationResize = () => {
      if ('ontouchstart' in window || navigator.maxTouchPoints > 1) {
        // 延遲 300ms 等待瀏覽器完成旋轉後再取得正確尺寸
        setTimeout(() => {
          setNoteWinPos({ x: 8, y: 8 });
          setNoteWinSize({ w: window.innerWidth - 16, h: window.innerHeight - 80 });
        }, 300);
      }
    };
    window.addEventListener('resize', handleOrientationResize);
    window.addEventListener('orientationchange', handleOrientationResize);
    return () => {
      window.removeEventListener('resize', handleOrientationResize);
      window.removeEventListener('orientationchange', handleOrientationResize);
    };
  }, [pdfDrawingOpen]);

  // 清空筆記（保留背景圖，只重置筆記 ID 為新增模式）
  const handlePdfDrawingNewNote = React.useCallback(() => {
    // 不重新截圖，保留現有背景圖，只將筆記 ID 設為 null（下次儲存會新增一筆記）
    setPdfDrawingNoteId(null);
    setPdfDrawingJson(undefined);
  }, []);

  // 換頁時自動儲存畫板
  const prevPdfDrawingPageRef = React.useRef<number>(1);
  React.useEffect(() => {
    if (prevPdfDrawingPageRef.current !== currentPage) {
      prevPdfDrawingPageRef.current = currentPage;
      if (pdfDrawingOpen && pdfDrawingBg) {
        // 自動儲存當前頁筆記（由 handlePdfDrawingSave 处理）
        // 對於換頁，就關閉畫板，等待新頁的自動開啟邏輯
        setPdfDrawingOpen(false);
      }
    }
  }, [currentPage, pdfDrawingOpen, pdfDrawingBg]);

  // 注意：移除「回到有筆記頁面自動開啟畫板」的逻輯，改為由使用者主動點擊手寫筆記按鈕才開啟
  const PEN_COLORS = [
    { value: '#000000', label: '黑色' },
    { value: '#1a56db', label: '藍色' },
    { value: '#e02424', label: '紅色' },
    { value: '#057a55', label: '綠色' },
    { value: '#7e3af2', label: '紫色' },
  ];
  const [pageHighlights, setPageHighlights] = useState<Record<number, HighlightMark[]>>({});
  const saveHighlightsMutation = trpc.pdfHighlights.saveHighlights.useMutation();
  const clearHighlightsMutation = trpc.pdfHighlights.clearHighlights.useMutation();
  const clearAllHighlightsMutation = trpc.pdfHighlights.clearAllHighlights.useMutation();
  // PDF 遮答案 mutations
  const saveMaskMutation = trpc.smartBookLearning.saveMask.useMutation();
  const deleteMaskMutation = trpc.smartBookLearning.deleteMask.useMutation();
  const { data: bookMasksData, refetch: refetchBookMasks } = trpc.smartBookLearning.getBookMasks.useQuery(
    { bookId: parseInt(bookId ?? '0') },
    { enabled: !!bookId && isTabVisible('enable_answer_mask'), staleTime: Infinity }
  );
  const { data: savedHighlights } = trpc.pdfHighlights.getHighlights.useQuery(
    { bookId: bookId ?? 0 },
    { enabled: !!bookId, staleTime: Infinity } // Infinity: 只在 bookId 變化時重新查詢，避免 mutation 後自動重查覆蓋已畫的標記
  );

  // savedHighlights 載入時完全覆寫 pageHighlights（包含 bookId 切換時的清空處理）
  const lastBookIdRef = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (savedHighlights !== undefined) {
      // savedHighlights 有資料：展開到 pageHighlights
      const grouped: Record<number, HighlightMark[]> = {};
      for (const h of savedHighlights) {
        if (!grouped[h.pageNumber]) grouped[h.pageNumber] = [];
        // DB 儲的 paths 欄位是線段陣列（新版格式），直接展開到頁面的 marks 陣列
        const marks = h.paths as HighlightMark[];
        if (Array.isArray(marks)) {
          grouped[h.pageNumber].push(...marks);
        }
      }
      setPageHighlights(grouped);
      lastBookIdRef.current = bookId ?? null;
    } else if (bookId !== lastBookIdRef.current) {
      // bookId 切換且尚未載入新資料：先清空避免殘留舊書標記
      setPageHighlights({});
    }
  }, [savedHighlights, bookId]);

  // bookMasksData 載入時更新 pageMasks
  React.useEffect(() => {
    if (bookMasksData?.masksByPage) {
      setPageMasks(bookMasksData.masksByPage);
    }
  }, [bookMasksData]);

  const handleHighlightsChange = React.useCallback((marks: HighlightMark[], skipUndo = false) => {
    // 推入 undo stack：儲存變更前的快照（限制 50 層防止記憶體溢出）
    if (!skipUndo) {
      undoStackRef.current = [
        ...undoStackRef.current.slice(-49),
        { ...undoStackRef.current[undoStackRef.current.length - 1] } // 將在下方 setPageHighlights 前先快照
      ];
      // 實際快照當前頁的標記（在 setPageHighlights 前記錄）
      setPageHighlights(prev => {
        undoStackRef.current[undoStackRef.current.length - 1] = { ...prev };
        setUndoCount(undoStackRef.current.length);
        return { ...prev, [currentPage]: marks };
      });
    } else {
      setPageHighlights(prev => ({ ...prev, [currentPage]: marks }));
    }
    if (bookId) {
      setIsSavingHighlights(true);
      saveHighlightsMutation.mutate(
        { bookId, pageNumber: currentPage, marks },
        { onSettled: () => setTimeout(() => setIsSavingHighlights(false), 800) }
      );
    }
  }, [bookId, currentPage, saveHighlightsMutation]);

  const handleUndo = React.useCallback(() => {
    if (undoStackRef.current.length === 0) return;
    const prev = undoStackRef.current.pop()!;
    setUndoCount(undoStackRef.current.length);
    // 將整個 pageHighlights 回復到快照狀態
    setPageHighlights(prev);
    // 將當前頁的標記同步儲存到伺服器
    const prevPageMarks = prev[currentPage] ?? [];
    if (bookId) {
      setIsSavingHighlights(true);
      saveHighlightsMutation.mutate(
        { bookId, pageNumber: currentPage, marks: prevPageMarks },
        { onSettled: () => setTimeout(() => setIsSavingHighlights(false), 800) }
      );
    }
  }, [bookId, currentPage, saveHighlightsMutation]);
  const HIGHLIGHT_COLORS = [
    { value: '#FFFF00', label: '黃色' },
    { value: '#90EE90', label: '綠色' },
    { value: '#87CEEB', label: '藍色' },
    { value: '#FFB6C1', label: '粉紅' },
    { value: '#FFA500', label: '橙色' },
  ];
  // 截圖
  const [bookCaptureTs, setBookCaptureTs] = useState<number>(0);
  const [bookScreenshotSrc, setBookScreenshotSrc] = useState<string | null>(null);
  // 手寫筆記截圖模式：用 captureTs 觸發，在 onCapture 回調中開啟畫板
  const [pendingDrawingCapture, setPendingDrawingCapture] = useState(false);
  // 「查看筆記」截圖模式：截圖完成後載入既有筆記
  const [pendingViewNoteCapture, setPendingViewNoteCapture] = useState<{ noteId: number; drawingJson?: string; backgroundImageUrl?: string | null } | null>(null);
  // 截圖問 AI 模式：記錄截圖前的 UI 狀態，截圖完成後還原
  const [pendingScreenshotRestore, setPendingScreenshotRestore] = useState<{ chat: boolean; sidebar: boolean; scale: number } | null>(null);
  // 截圖前暫存的縮放比例（截完後還原）
  const pendingScaleRestoreRef = React.useRef<number | null>(null);
  const handleBookCapture = (dataUrl: string) => {
    // 還原縮放比例（若有暫存）
    if (pendingScaleRestoreRef.current !== null) {
      setPdfScale(pendingScaleRestoreRef.current);
      pendingScaleRestoreRef.current = null;
    }
    if (pendingViewNoteCapture) {
      const { noteId, drawingJson, backgroundImageUrl } = pendingViewNoteCapture;
      setPendingViewNoteCapture(null);
      // 若有儲存的 PDF 底圖（S3 URL），直接使用，不用新截圖
      setPdfDrawingBg(backgroundImageUrl ?? dataUrl);
      setPdfDrawingKey(k => k + 1); setPdfDrawingOpen(true);
      setPdfDrawingPage(currentPage);
      setPdfDrawingNoteId(noteId);
      setPdfDrawingJson(drawingJson);
    } else if (pendingDrawingCapture) {
      setPendingDrawingCapture(false);
      openPdfDrawingCanvas(dataUrl);
    } else {
      setBookScreenshotSrc(dataUrl);
      // 截圖完成後還原 UI 狀態
      if (pendingScreenshotRestore) {
        const { chat, sidebar } = pendingScreenshotRestore;
        setPendingScreenshotRestore(null);
        if (chat) setShowChat(true);
        if (sidebar) setShowSidebar(true);
      }
    }
  };
  // 統一截圖前處理：重置縮放到 100%，關閉側欄，等待渲染後截圖
  const triggerCapture = React.useCallback((opts?: { drawingMode?: boolean; viewNote?: { noteId: number; drawingJson?: string }; chatWasOpen?: boolean; sidebarWasOpen?: boolean }) => {
    const chatWasOpen = opts?.chatWasOpen ?? showChat;
    const sidebarWasOpen = opts?.sidebarWasOpen ?? showSidebar;
    const scaleWas = pdfScale;
    const needScaleReset = Math.round(scaleWas * 100) !== 100;
    const needLayoutChange = chatWasOpen || sidebarWasOpen;
    // 記錄還原資訊
    if (needScaleReset) pendingScaleRestoreRef.current = scaleWas;
    if (opts?.drawingMode) setPendingDrawingCapture(true);
    if (opts?.viewNote) setPendingViewNoteCapture(opts.viewNote);
    if (!opts?.drawingMode && !opts?.viewNote) {
      setPendingScreenshotRestore({ chat: chatWasOpen, sidebar: sidebarWasOpen, scale: scaleWas });
    }
    if (needLayoutChange) { setShowChat(false); setShowSidebar(false); }
    if (needScaleReset) setPdfScale(1.0);
    // 若有任何變化需等待重新渲染，否則直接截圖
    const delay = (needScaleReset || needLayoutChange) ? 350 : 0;
    setTimeout(() => setBookCaptureTs(Date.now()), delay);
  }, [showChat, showSidebar, pdfScale]);
  // 購書憑證
  const [voucherDialogOpen, setVoucherDialogOpen] = useState(false);
  const [voucherInput, setVoucherInput] = useState("");
  const [voucherCode, setVoucherCode] = useState<string | null>(null); // 已兌換的憑證編號
  const [voucherSuccess, setVoucherSuccess] = useState<{ message: string; credits: number } | null>(null);
  // 取得浮水印設定
  const { data: watermarkSettings } = trpc.watermarkPublic.getPublicSettings.useQuery();
  // 取得學員唯一浮水印碼（系統自動產生）
  const { data: myWatermarkData } = trpc.watermarkPublic.getMyWatermarkCode.useQuery();
  // 檢查是否已兌換過
  const { data: voucherStatus } = trpc.bookVoucher.checkRedeemed.useQuery(
    { bookId },
    { enabled: !!bookId }
  );
  // 兌換購書憑證
  const redeemVoucherMutation = trpc.bookVoucher.redeemVoucher.useMutation({
    onSuccess: (data) => {
      if (data.alreadyRedeemed) {
        toast.info(data.message);
        setVoucherCode(voucherInput);
        setVoucherDialogOpen(false);
      } else {
        setVoucherCode(voucherInput);
        setVoucherSuccess({ message: data.message, credits: data.creditsGranted });
        setVoucherDialogOpen(false);
      }
    },
    onError: (err) => toast.error("兌換失敗：" + err.message),
  });
  // 浮水印碼：優先使用學員唯一碼，不再依賴購書憑證碼
  const studentWatermarkCode = myWatermarkData?.code ?? null;

  // 若已兌換過，直接設定 voucherCode（保留相容性，但浮水印已改用學員碼）
  React.useEffect(() => {
    if (voucherStatus?.redeemed && voucherStatus.record?.voucherCode) {
      setVoucherCode(voucherStatus.record.voucherCode);
    }
  }, [voucherStatus]);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const splitFileInputRef = useRef<HTMLInputElement>(null);

  // 比例對應的 flex 數値
  const ratioMap = { '1:1': [1, 1], '3:7': [3, 7], '7:3': [7, 3] };
  const [pdfFlex, chatFlex] = ratioMap[splitRatio];

  const { data: chapters = [], isLoading } = trpc.tutorChat.getChapters.useQuery({ bookId });
  const topChapters = chapters.filter((c) => !c.parentChapterId);

  const [savedBookMsgIds, setSavedBookMsgIds] = React.useState<Set<number>>(new Set());
  const [expandedMsgs, setExpandedMsgs] = React.useState<Set<number>>(new Set());
  const saveBookNoteMutation = trpc.savedNotes.save.useMutation({
    onSuccess: (_data, variables) => {
      const idx = (variables as any)._msgIdx ?? -1;
      setSavedBookMsgIds(prev => { const next = new Set(prev); next.add(idx); return next; });
      toast.success('已收藏到「智能書本」筆記！');
      utils.savedNotes.list.invalidate();
      utils.savedNotes.totalCount.invalidate();
    },
    onError: () => toast.error('收藏失敗，請稍後再試'),
  });

  const getPageFullTextMutation = trpc.tutorPublic.getPageFullText.useMutation({
    onSuccess: (data) => {
      // 静默儲存快取，不顯示全文給學生
      setPageFullText(data.text);
      setIsFetchingPageText(false);
    },
    onError: () => {
      setIsFetchingPageText(false);
    },
  });

  const handleFetchPageFullText = () => {
    if (!bookId || !currentPage) return;
    setPageTextSelection("");
    setIsFetchingPageText(true);
    setPageFullText(null);
    getPageFullTextMutation.mutate({ bookId, page: currentPage });
  };

  useEffect(() => {
    if (!showPageTextDialog) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const readSelection = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const selection = window.getSelection();
        const text = selection?.toString().trim() ?? "";
        const anchorNode = selection?.anchorNode;
        const focusNode = selection?.focusNode;
        const panel = pageTextLayerRef.current;
        const isInsidePanel = !!panel && !!anchorNode && !!focusNode
          && panel.contains(anchorNode)
          && panel.contains(focusNode);
        setPageTextSelection(isInsidePanel && text.length > 0 ? text : "");
      }, 120);
    };

    document.addEventListener("selectionchange", readSelection);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("selectionchange", readSelection);
    };
  }, [showPageTextDialog]);

  const encodeExternalKeyword = (text: string, encoding?: string) => {
    if (encoding === "big5") {
      // Match the existing ExternalSearchButtons behavior for legacy endpoints.
      // @ts-ignore
      return escape(text);
    }
    return encodeURIComponent(text);
  };

  const copyPageTextSelection = async () => {
    const selected = pageTextSelection.trim();
    if (!selected) return;
    await navigator.clipboard.writeText(selected);
    toast.success("已複製選取文字");
  };

  const openPageTextExternalSearch = async (button: { name: string; urlTemplate: string; encoding?: string }) => {
    const selected = pageTextSelection.trim();
    if (!selected) return;
    await navigator.clipboard.writeText(selected);
    const encoded = encodeExternalKeyword(selected, button.encoding);
    const url = button.urlTemplate.includes("{query}")
      ? button.urlTemplate.replace("{query}", encoded)
      : button.urlTemplate;
    window.open(url, "_blank", "noopener,noreferrer");
    toast.success(`已複製文字並開啟 ${button.name}`);
  };

  const splitAskMutation = trpc.tutorChat.ask.useMutation({
    onSuccess: (data) => {
      setChatSessionId(data.sessionId);
      setChatMessages((prev) => prev.filter(m => m.content !== '__loading__').concat({
        role: 'assistant',
        content: data.answer,
        sources: data.sources,
        createdAt: Date.now(),
        followUpQuestions: (data as any).followUpQuestions ?? [],
      }));
      setIsAsking(false);
      isAskingRef.current = false;
    },
    onError: (error) => {
      setChatMessages(prev => prev.filter(m => m.content !== '__loading__'));
      toast.error('提問失敗：' + error.message);
      setIsAsking(false);
      isAskingRef.current = false;
    },
  });

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const handleSplitSend = () => {
    const q = chatInput.trim();
    if ((!q && splitPendingImages.length === 0) || isAskingRef.current) return;
    isAskingRef.current = true; // 同步設定，防止 Android 觸控重複觸發
    const displayContent = q || '（圖片提問）';
    setChatMessages(prev => [...prev,
      { role: 'user', content: displayContent, imageUrls: splitPendingImages.length > 0 ? [...splitPendingImages] : undefined, createdAt: Date.now() },
      { role: 'assistant', content: '__loading__', createdAt: Date.now() }
    ]);
    setChatInput("");
    setIsAsking(true);
    const imgs = [...splitPendingImages];
    setSplitPendingImages([]);
    const history = chatMessages.filter(m => m.content !== '__loading__').slice(-6).map(m => ({ role: m.role, content: m.content }));
    splitAskMutation.mutate({ bookId, question: displayContent, sessionId: chatSessionId, history, chapterId: selectedChapterId, imageUrls: imgs.length > 0 ? imgs : undefined, currentPage });
  };


  const readFileAsBase64Split = async (file: File, cb: (b64: string) => void) => {
    try {
      const dataUrl = await compressImage(file, 1920, 0.8);
      cb(dataUrl);
    } catch {
      const reader = new FileReader();
      reader.onload = (e) => {
        if (e.target?.result) {
          let dataUrl = e.target.result as string;
          if (dataUrl.startsWith('data:') && !dataUrl.startsWith('data:image/')) {
            dataUrl = dataUrl.replace(/^data:[^;]*;base64,/, 'data:image/png;base64,');
          }
          cb(dataUrl);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSplitFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    if (splitPendingImages.length >= 2) { toast.error('最多只能附上 2 張圖片'); return; }
    readFileAsBase64Split(files[0], (b64) => setSplitPendingImages(prev => [...prev, b64]));
    e.target.value = '';
  };

  const handleSplitPaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const file = items[i].getAsFile();
        if (file) {
          if (splitPendingImages.length >= 2) { toast.error('最多只能附上 2 張圖片'); return; }
          readFileAsBase64Split(file, (b64) => setSplitPendingImages(prev => [...prev, b64]));
        }
      }
    }
  };

  const jumpToPage = (page: number) => { setCurrentPage(page); setPageInputValue(String(page)); };

  // 外部跳頁（手寫筆記點「書本」按鈕時觸發）
  useEffect(() => {
    if (externalJumpPage && externalJumpPage > 0) {
      jumpToPage(externalJumpPage);
      onJumpConsumed?.();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalJumpPage]);

  // 頁碼變化時同步輸入框顯示値（鍵盤翹頁、外部跳頁等）
  useEffect(() => { setPageInputValue(String(currentPage)); }, [currentPage]);

  // 頁碼變化時自動靈默預擷取前後頁快取
  useEffect(() => {
    if (!bookId || !currentPage) return;
    // 延遲 300ms 避免快速翻頁時連續觸發大量請求
    const timer = setTimeout(() => {
      const pagesToPrefetch = [currentPage - 1, currentPage, currentPage + 1].filter(p => p > 0);
      pagesToPrefetch.forEach(p => {
        getPageFullTextMutation.mutate({ bookId, page: p });
      });
    }, 300);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, bookId]);

  // 鍵盤左右方向鍵翻頁、+/- 縮放 PDF
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 若目前 focus 在輸入框（textarea, input）內則不觸發
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === 'textarea' || tag === 'input') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentPage(p => Math.max(1, p - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setCurrentPage(p => p + 1);
      } else if (e.key === '+' || e.key === '=') {
        // + 或 = 鍵放大（= 是未按 Shift 的 + 鍵）
        e.preventDefault();
        setPdfScale(s => Math.min(3.0, Math.round((s + 0.1) * 10) / 10));
      } else if (e.key === '-') {
        // - 鍵縮小
        e.preventDefault();
        setPdfScale(s => Math.max(0.5, Math.round((s - 0.1) * 10) / 10));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // 書本選擇器 UI
  const bookPickerUI = (
    <div className="relative">
      <button
        onClick={() => setShowBookPicker(!showBookPicker)}
        className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border border-border bg-background hover:bg-muted transition-colors w-full max-w-full"
        title="切換書本"
      >
        <BookOpen className="w-3.5 h-3.5 text-primary flex-shrink-0" />
        <span className="truncate text-foreground font-medium">
          {booksLoading ? '載入中...' : (selectedBook?.title ?? '選擇書本')}
        </span>
        <ChevronDown className="w-3 h-3 text-muted-foreground flex-shrink-0" />
      </button>
      {showBookPicker && (
        <div className="absolute top-full left-0 mt-1 w-72 bg-background border border-border rounded-xl shadow-lg z-50 overflow-hidden">
          <div className="p-2 border-b border-border">
            <p className="text-xs font-semibold text-muted-foreground px-1">選擇要閱讀的書本</p>
          </div>
          <div className="max-h-64 overflow-y-auto">
            {booksLoading ? (
              <div className="flex justify-center py-6"><Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /></div>
            ) : allBooks.length === 0 ? (
              <div className="text-center py-6 text-xs text-muted-foreground">目前沒有公開的書本</div>
            ) : (
              allBooks.map(b => (
                <button
                  key={b.id}
                  onClick={() => { setSelectedBookId(b.id); setShowBookPicker(false); setCurrentPage(1); }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/60 transition-colors ${
                    b.id === selectedBookId ? 'bg-primary/10' : ''
                  }`}
                >
                  {b.coverImageUrl ? (
                    <img src={b.coverImageUrl} alt="" className="w-8 h-10 object-cover rounded flex-shrink-0 border border-border" />
                  ) : (
                    <div className="w-8 h-10 rounded flex-shrink-0 border border-border bg-muted flex items-center justify-center">
                      <BookOpen className="w-4 h-4 text-muted-foreground" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className={`text-xs font-medium truncate ${b.id === selectedBookId ? 'text-primary' : 'text-foreground'}`}>{b.title}</p>
                    {b.author && <p className="text-[10px] text-muted-foreground truncate">{b.author}</p>}
                    <p className="text-[10px] text-muted-foreground">{b.totalPages} 頁</p>
                  </div>
                  {b.id === selectedBookId && <Check className="w-3.5 h-3.5 text-primary flex-shrink-0" />}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );

  const isHandout = (selectedBook as any)?.contentType === 'handout';

  if (!pdfUrl) return (
    <div className="flex-1 flex flex-col items-center justify-center gap-4">
      <div className="text-center text-muted-foreground">
        <BookMarked className="w-12 h-12 mx-auto mb-3 opacity-30" />
        <p>此書尚未上傳 PDF</p>
        <p className="text-xs mt-1">請選擇其他書本</p>
      </div>
      {bookPickerUI}
    </div>
  );

  const pdfSrc = `${pdfUrl}#page=${currentPage}&toolbar=0&navpanes=0&scrollbar=0`;

  return (
    <div className="flex flex-1 overflow-hidden" style={{ minHeight: 0 }}>
      {/* 隱藏的 file input */}
      <input ref={splitFileInputRef} type="file" accept="image/*" className="hidden" onChange={handleSplitFileSelect} />

      {/* 購書憑證對話框 */}
      {voucherDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-background border border-border rounded-2xl shadow-2xl p-6 w-full max-w-sm mx-4">
            <div className="flex flex-col items-center text-center mb-5">
              <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center mb-3">
                <BookOpen className="w-7 h-7 text-primary" />
              </div>
              <h2 className="text-lg font-bold text-foreground mb-1">
                {isHandout ? '學員編號驗證' : '購書憑證驗證'}
              </h2>
              <p className="text-sm text-muted-foreground">
                {isHandout
                  ? '請輸入您的學員編號以解鎖閱讀'
                  : (watermarkSettings?.voucherPrompt || '請輸入您的購書憑證編號以解鎖閱讀')}
              </p>
            </div>
            <Input
              value={voucherInput}
              onChange={e => setVoucherInput(e.target.value)}
              placeholder={isHandout ? '請輸入學員編號' : '請輸入憑證編號'}
              className="mb-3"
              onKeyDown={e => {
                if (e.key === 'Enter' && voucherInput.trim()) {
                  redeemVoucherMutation.mutate({ bookId, voucherCode: voucherInput.trim() });
                }
              }}
              autoFocus
            />
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => setVoucherDialogOpen(false)}
              >
                取消
              </Button>
              <Button
                className="flex-1"
                disabled={!voucherInput.trim() || redeemVoucherMutation.isPending}
                onClick={() => redeemVoucherMutation.mutate({ bookId, voucherCode: voucherInput.trim() })}
              >
                {redeemVoucherMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
                {isHandout ? '確認編號' : '確認憑證'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 購書成功感謝動畫 */}
      {voucherSuccess && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-background border border-border rounded-2xl shadow-2xl p-8 w-full max-w-sm mx-4 text-center">
            <div className="w-20 h-20 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center mx-auto mb-4">
              <span className="text-4xl">🎉</span>
            </div>
            <h2 className="text-xl font-bold text-foreground mb-2">購書成功！</h2>
            <p className="text-sm text-muted-foreground mb-3">{voucherSuccess.message}</p>
            {voucherSuccess.credits > 0 && (
              <div className="bg-primary/10 rounded-xl py-3 px-4 mb-4">
                <p className="text-2xl font-bold text-primary">+{voucherSuccess.credits} 點</p>
                <p className="text-xs text-muted-foreground mt-0.5">已存入您的帳戶</p>
              </div>
            )}
            <Button className="w-full" onClick={() => setVoucherSuccess(null)}>開始閱讀</Button>
          </div>
        </div>
      )}

      {/* 左側章節列表 */}
      {showSidebar && (
        <div className="w-52 flex-shrink-0 border-r border-border overflow-y-auto bg-muted/20" style={{ fontSize: `${Math.max(11, fontSize - 2)}px` }}>
          <div className="p-3">
            <p className="font-semibold text-muted-foreground mb-1 uppercase tracking-wide" style={{ fontSize: `${Math.max(9, fontSize - 5)}px` }}>章節目錄</p>
            {isLoading ? (
              <div className="flex justify-center py-4"><Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /></div>
            ) : (
              <div className="space-y-1.5">
                {topChapters.map((chapter) => {
                  // 計算此章節範圍內有螢光筆標記的頁數
                  const chStart = chapter.startPage ?? 1;
                  const chEnd = chapter.endPage ?? chStart;
                  const markedPages = Object.entries(pageHighlights).filter(([pg, marks]) => {
                    const p = Number(pg);
                    return p >= chStart && p <= chEnd && marks.length > 0;
                  }).length;
                  return (
                  <div key={chapter.id}>
                    <button
                      className={`w-full text-left px-2 py-2 rounded-md transition-colors hover:bg-primary/10 hover:text-primary ${
                        currentPage === (chapter.startPage ?? 1) ? 'bg-primary/10 text-primary font-semibold' : ''
                      }`}
                      onClick={() => {
                        if (chapter.startPage) jumpToPage(chapter.startPage);
                        setSelectedChapterId(chapter.id);
                        setSelectedChapterTitle(chapter.title);
                      }}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="block break-words whitespace-normal leading-relaxed flex-1 font-semibold text-primary" style={{ fontSize: `${Math.max(11, fontSize - 2)}px` }}>{chapter.title}</span>
                        {markedPages > 0 && (
                          <span className="flex-shrink-0 bg-yellow-400 text-yellow-900 text-[9px] font-bold px-1 py-0.5 rounded-full leading-none" title={`${markedPages} 頁有螢光筆標記`}>{markedPages}</span>
                        )}
                      </div>
                      {chapter.startPage && (
                        <span className="text-orange-500 dark:text-orange-400 text-[10px] font-medium">p.{chapter.startPage}</span>
                      )}
                    </button>
                    {chapters.filter(c => c.parentChapterId === chapter.id).map(sub => (
                      <button
                        key={sub.id}
                        className="w-full text-left pl-4 pr-2 py-1.5 rounded-md text-muted-foreground hover:text-primary hover:bg-primary/5 transition-colors"
                        onClick={() => { if (sub.startPage) jumpToPage(sub.startPage); setSelectedChapterId(sub.id); setSelectedChapterTitle(sub.title); }}
                      >
                        <span className="block break-words whitespace-normal leading-relaxed" style={{ fontSize: `${Math.max(10, fontSize - 3)}px` }}>▸ {sub.title}</span>
                      </button>
                    ))}
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 中間 PDF 區 */}
      <div className="flex flex-col overflow-hidden" style={{ flex: pdfFlex, minWidth: 0, minHeight: 0 }}>
        {/* 工具列：兩排設計，PAD 友善 */}
        <div className="flex flex-col border-b border-border bg-background flex-shrink-0 select-none" style={{ WebkitUserSelect: 'none', userSelect: 'none', WebkitTouchCallout: 'none' }}>
          {/* 第一排：目錄 + 書本選擇 + 頁碼 + 縮放 + 截圖 + AI問答開關 */}
          <div className="flex items-center gap-1.5 px-3 pt-2 pb-1 min-w-0 flex-wrap select-none" style={{ WebkitUserSelect: 'none', userSelect: 'none' }}>
            <button
              className="flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg hover:bg-muted transition-colors flex-shrink-0 text-muted-foreground"
              onClick={() => setShowSidebar(!showSidebar)}
              title={showSidebar ? '收起目錄' : '展開目錄'}
            >
              <BookMarked className="w-3.5 h-3.5" />
              <span>{showSidebar ? '收合章節' : '展開章節'}</span>
            </button>
            <div className="flex-1 min-w-0 overflow-hidden" style={{ minWidth: 80 }}>{bookPickerUI}</div>
            {/* 頁碼控制 */}
            <div className="flex items-center gap-1 bg-muted/60 rounded-lg px-1.5 py-1 flex-shrink-0">
              <button
                className="w-6 h-6 flex items-center justify-center rounded hover:bg-background text-muted-foreground hover:text-foreground disabled:opacity-30 transition-colors"
                onClick={() => { if (currentPage > 1) { setCurrentPage(p => p - 1); } }}
                disabled={currentPage <= 1}
                title="上一頁"
              ><ChevronLeft className="w-3.5 h-3.5" /></button>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={pageInputValue}
                onChange={e => setPageInputValue(e.target.value)}
                onFocus={e => e.target.select()}
                onBlur={() => {
                  const v = parseInt(pageInputValue);
                  if (!isNaN(v) && v >= 1) { setCurrentPage(v); setPageInputValue(String(v)); }
                  else setPageInputValue(String(currentPage));
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    const v = parseInt(pageInputValue);
                    if (!isNaN(v) && v >= 1) { setCurrentPage(v); setPageInputValue(String(v)); }
                    else setPageInputValue(String(currentPage));
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                className="w-10 h-6 text-xs text-center border border-border rounded bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary/50"
                title="目前頁碼（可手動輸入跳頁）"
              />
              <span className="text-xs text-muted-foreground">頁</span>
              <button
                className="w-6 h-6 flex items-center justify-center rounded hover:bg-background text-muted-foreground hover:text-foreground transition-colors"
                onClick={() => setCurrentPage(p => p + 1)}
                title="下一頁"
              ><ChevronRight className="w-3.5 h-3.5" /></button>
            </div>
            {/* 縮放按鈕 */}
            <button
              onClick={() => {
                const next = !showPageTextDialog;
                setShowPageTextDialog(next);
                if (next) handleFetchPageFullText();
              }}
              disabled={!bookId || !currentPage}
              className={`flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg border transition-colors flex-shrink-0 ${
                showPageTextDialog
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-border text-muted-foreground hover:text-foreground hover:bg-muted'
              } disabled:opacity-40`}
              title="顯示本頁雲端文字層，可選取文字後開啟外部 AI"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>文字層</span>
            </button>
            <div className="flex items-center gap-0.5 border border-border rounded-lg overflow-hidden flex-shrink-0">
              <button
                onClick={() => setPdfScale(s => Math.max(0.5, Math.round((s - 0.1) * 10) / 10))}
                disabled={pdfScale <= 0.5}
                className="p-1.5 hover:bg-muted disabled:opacity-30 text-muted-foreground"
                title="縮小 (-10%)"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setPdfScale(1.0)}
                className="px-1.5 py-1 text-xs text-muted-foreground hover:text-foreground min-w-[40px] text-center"
                title="點擊回到 100%"
              >
                {Math.round(pdfScale * 100)}%
              </button>
              <button
                onClick={() => setPdfScale(s => Math.min(3.0, Math.round((s + 0.1) * 10) / 10))}
                disabled={pdfScale >= 3.0}
                className="p-1.5 hover:bg-muted disabled:opacity-30 text-muted-foreground"
                title="放大 (+10%)"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
            {/* 截圖按鈕 */}
            {/* iPad 專屬截圖按鈕：觸控裝置才顯示 */}
            {isTouchDevice && (
              <button
                className="flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg border transition-colors flex-shrink-0 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/20 border-blue-300"
                onClick={() => triggerCapture({ drawingMode: false })}
                title="截圖 PDF 發問 AI"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>截圖</span>
              </button>
            )}
            {/* 筆記按鈕：iPad 顯示「手寫筆記」，電腦顯示「貼圖筆記」（浮動視窗，可跨頁） */}
            {!isTouchDevice && (
              <button
                className={`flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg border transition-colors flex-shrink-0 ${
                  bookId && pdfNotePages.includes(currentPage)
                    ? 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 border-emerald-400'
                    : 'text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/20 border-amber-300'
                }`}
                onClick={async () => {
                  const numBid = parseInt(bookId ?? '0');
                  if (!numBid) return;
                  // 若已開啟同一頁筆記，不重複開啟
                  if (isNotepadOpen && notepadPayload?.bookId === numBid && notepadPayload?.pageNumber === currentPage) return;
                  try {
                    const notes = await utils.pdfImageNotes.getByPage.fetch({ bookId: numBid, pageNumber: currentPage });
                    if (notes.length > 0) {
                      const latest = notes[0];
                      openNotepad({
                        bookId: numBid,
                        pageNumber: currentPage,
                        noteId: latest.id,
                        drawingJson: latest.drawingJson ?? undefined,
                        backgroundImageUrl: (latest as any).backgroundImageUrl ?? null,
                      });
                      return;
                    }
                  } catch {}
                  openNotepad({
                    bookId: numBid,
                    pageNumber: currentPage,
                    noteId: null,
                  });
                }}
                title={bookId && pdfNotePages.includes(currentPage) ? '查看此頁筆記（浮動視窗，可跨頁）' : '開啟筆記畫板（可貼截圖）'}
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>{bookId && pdfNotePages.includes(currentPage) ? '查看筆記' : '貼圖筆記'}</span>
              </button>
            )}
            {isTouchDevice && (
              <button
                className={`flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg border transition-colors flex-shrink-0 ${
                  bookId && pdfNotePages.includes(currentPage)
                    ? 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 border-emerald-400'
                    : 'text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/20 border-amber-300'
                }`}
                onClick={async () => {
                  // 先用 flushSync 同步清空截圖和 appendScreenshot
                  flushSync(() => { setPdfDrawingInitialScreenshot(null); setPdfDrawingAppendScreenshot(null); });
                  if (bookId) {
                    try {
                      const notes = await utils.pdfImageNotes.getByPage.fetch({ bookId, pageNumber: currentPage });
                      if (notes.length > 0) {
                        const latest = notes[0];
                        const bgUrl = (latest as any).backgroundImageUrl;
                        setPdfDrawingBg(bgUrl ?? null);
                        setPdfDrawingKey(k => k + 1); setPdfDrawingOpen(true);
                        setPdfDrawingPage(currentPage);
                        setPdfDrawingNoteId(latest.id);
                        setPdfDrawingJson(latest.drawingJson ?? undefined);
                        return;
                      }
                    } catch {}
                  }
                  // 無筆記：直接開空白畫板（不截圖 PDF 為背景）
                  setPdfDrawingBg(null);
                  setPdfDrawingKey(k => k + 1); setPdfDrawingOpen(true);
                  setPdfDrawingPage(currentPage);
                  setPdfDrawingNoteId(null);
                  setPdfDrawingJson(undefined);
                }}
                title={bookId && pdfNotePages.includes(currentPage) ? '查看此頁手寫筆記' : '開啟手寫筆記（空白畫板）'}
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                <span>{bookId && pdfNotePages.includes(currentPage) ? '查看筆記' : '手寫筆記'}</span>
              </button>
            )}
            {/* 分割比例按鈕（只在開啟問答時顯示） */}
            {showChat && (
              <div className="flex items-center gap-0.5 bg-muted/60 rounded-lg p-0.5 flex-shrink-0">
                {(['7:3', '1:1', '3:7'] as const).map(ratio => (
                  <button
                    key={ratio}
                    onClick={() => setSplitRatio(ratio)}
                    className={`text-[10px] px-2 py-1 rounded-md font-medium transition-colors ${
                      splitRatio === ratio
                        ? 'bg-primary text-white shadow-sm'
                        : 'text-muted-foreground hover:text-foreground hover:bg-background'
                    }`}
                    title={ratio === '7:3' ? 'PDF 大' : ratio === '1:1' ? '各半' : 'AI 大'}
                  >{ratio}</button>
                ))}
              </div>
            )}
            {/* 遮答案按鈕（只在 enable_answer_mask 開啟時顯示） */}
            {isTabVisible('enable_answer_mask') && (
              <>
                <button
                  className={`flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg border transition-colors flex-shrink-0 ${
                    isMaskMode
                      ? 'bg-red-500 text-white border-red-500'
                      : 'text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20 border-red-300'
                  }`}
                  onClick={() => { setIsMaskMode(v => !v); setHighlightMode(false); }}
                  title={isMaskMode ? '退出遮罩模式' : '進入遮罩模式（框選要遮住的答案區域）'}
                >
                  <span>🚫 遮答案</span>
                </button>
                {/* 一鍵清除按鈕：清除當前頁的所有遮罩 */}
                {(pageMasks[currentPage] ?? []).length > 0 && (
                  <button
                    className="flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg border transition-colors flex-shrink-0 text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-950/20 border-orange-300"
                    onClick={() => {
                      const bookIdNum = parseInt(bookId ?? '0');
                      setPageMasks(prev => ({ ...prev, [currentPage]: [] }));
                      saveMaskMutation.mutate({ bookId: bookIdNum, page: currentPage, masks: [] });
                    }}
                    title="清除此頁所有遮罩"
                    disabled={saveMaskMutation.isPending}
                  >
                    <span>🧹 一鍵清除</span>
                  </button>
                )}
              </>
            )}
            <button
              className={`flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg transition-colors flex-shrink-0 ml-auto ${
                showChat ? 'bg-primary text-white' : 'text-primary hover:bg-primary/10 border border-primary/30'
              }`}
              onClick={() => setShowChat(!showChat)}
              title={showChat ? '關閉 AI 問答' : '開啟 AI 問答'}
            >
              <span className="font-medium">問 AI</span>
            </button>
          </div>
          {/* 第二排：筆記工具列 */}
          <div className="flex flex-col gap-0 px-3 pb-2 select-none" style={{ WebkitUserSelect: 'none', userSelect: 'none' }}>
          <div className="flex items-center gap-1 flex-wrap bg-muted/60 rounded-lg px-1.5 py-1">
              {/* 拖曳模式按鈕（螢光筆開啟時顯示） */}
              {highlightMode && (
                <button
                  onClick={() => setIsPanMode(p => !p)}
                  className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors ${
                    isPanMode
                      ? 'bg-blue-500 text-white shadow-sm'
                      : 'text-muted-foreground hover:text-foreground hover:bg-background'
                  }`}
                  title={isPanMode ? '拖曳模式（點擊切回書寫）' : '切換拖曳模式'}
                >
                  <Hand className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{isPanMode ? '拖曳' : '拖曳'}</span>
                </button>
              )}
              {/* 螢光筆按鈕 */}
              <button
                onClick={() => { setHighlightMode(true); setAnnotationMode("highlighter"); setIsPanMode(false); }}
                className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors ${
                  highlightMode && annotationMode === "highlighter"
                    ? 'bg-yellow-400 text-yellow-900 shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-background'
                }`}
                title="螢光筆"
              >
                <Highlighter className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">螢光筆</span>
              </button>
              {/* 一般筆按鈕 */}
              <button
                onClick={() => { setHighlightMode(true); setAnnotationMode("pen"); setIsPanMode(false); }}
                className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors ${
                  highlightMode && annotationMode === "pen"
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-background'
                }`}
                title="一般筆"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">筆</span>
              </button>
              {/* 更多工具按鈕（展開/收合直線/矩形/圓形/便利貼） */}
              <button
                onClick={() => setShowExtraTools(v => !v)}
                className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors ${
                  showExtraTools || ['line','rect','ellipse','sticky'].includes(annotationMode)
                    ? 'bg-blue-100 text-blue-700 shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-background'
                }`}
                title="更多工具（直線/矩形/圓形/便利貼）"
              >
                <span className="text-xs">⊞</span>
                <span className="hidden sm:inline">更多</span>
              </button>
              {/* 展開後的特殊工具 */}
              {(showExtraTools || ['line','rect','ellipse','sticky'].includes(annotationMode)) && (
                <>
                  {/* 直線按鈕 */}
                  <button
                    onClick={() => { setHighlightMode(true); setAnnotationMode("line"); setIsPanMode(false); }}
                    className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors ${
                      highlightMode && annotationMode === "line"
                        ? 'bg-blue-500 text-white shadow-sm'
                        : 'text-muted-foreground hover:text-foreground hover:bg-background'
                    }`}
                    title="直線"
                  >
                    <span className="text-xs font-bold">/</span>
                    <span className="hidden sm:inline">直線</span>
                  </button>
                  {/* 矩形按鈕 */}
                  <button
                    onClick={() => { setHighlightMode(true); setAnnotationMode("rect"); setIsPanMode(false); }}
                    className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors ${
                      highlightMode && annotationMode === "rect"
                        ? 'bg-blue-500 text-white shadow-sm'
                        : 'text-muted-foreground hover:text-foreground hover:bg-background'
                    }`}
                    title="矩形"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">矩形</span>
                  </button>
                  {/* 橢圓按鈕 */}
                  <button
                    onClick={() => { setHighlightMode(true); setAnnotationMode("ellipse"); setIsPanMode(false); }}
                    className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors ${
                      highlightMode && annotationMode === "ellipse"
                        ? 'bg-blue-500 text-white shadow-sm'
                        : 'text-muted-foreground hover:text-foreground hover:bg-background'
                    }`}
                    title="圓形/橢圓"
                  >
                    <Circle className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">圓形</span>
                  </button>
                  {/* 便利貼按鈕 */}
                  <button
                    onClick={() => { setHighlightMode(true); setAnnotationMode("sticky"); setIsPanMode(false); }}
                    className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors ${
                      highlightMode && annotationMode === "sticky"
                        ? 'bg-yellow-300 text-yellow-900 shadow-sm'
                        : 'text-muted-foreground hover:text-foreground hover:bg-background'
                    }`}
                    title="便利貼"
                  >
                    <StickyNote className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">便利貼</span>
                  </button>
                </>
              )}
              {/* 橡皮擦按鈕 */}
              <button
                onClick={() => { setHighlightMode(true); setAnnotationMode("eraser"); setIsPanMode(false); }}
                className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors ${
                  highlightMode && annotationMode === "eraser"
                    ? 'bg-gray-400 text-white shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-background'
                }`}
                title="橡皮擦"
              >
                <Eraser className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">橡皮擦</span>
              </button>
              {/* Undo 撤銷按鈕（有筆劃历史時顯示） */}
              {highlightMode && undoCount > 0 && (
                <button
                  onClick={handleUndo}
                  className="flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors text-muted-foreground hover:text-foreground hover:bg-background"
                  title="撤銷上一筆（Ctrl+Z）"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">撤銷</span>
                </button>
              )}
              {/* 恢復滑鼠按鈕（在任何筆記模式下都顯示） */}
              {highlightMode && (
                <button
                  onClick={() => { setHighlightMode(false); setIsPanMode(false); }}
                  className="flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors text-muted-foreground hover:text-foreground hover:bg-background"
                  title="恢復滑鼠（關閉筆記模式，可正常點擊 PDF）"
                >
                  <MousePointer2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">恢復滑鼠</span>
                </button>
              )}
              {/* 關閉筆記模式（X 按鈕保留作為緊湊版） */}
              {/* 螢光筆粗細選擇 */}
              {highlightMode && annotationMode === "highlighter" && (
                <div className="flex items-center gap-0.5 ml-1">
                  {[{ size: 12, label: '細' }, { size: 20, label: '標準' }, { size: 32, label: '粗' }].map(s => (
                    <button
                      key={s.size}
                      onClick={() => { setHighlightLineWidth(s.size); localStorage.setItem('ibrain_highlight_line_width', String(s.size)); }}
                      className={`text-[10px] px-1.5 py-0.5 rounded font-medium transition-colors ${
                        highlightLineWidth === s.size
                          ? 'bg-yellow-400 text-yellow-900'
                          : 'text-muted-foreground hover:text-foreground hover:bg-background'
                      }`}
                      title={`螢光筆${s.label}（${s.size}px）`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              )}
              {/* 儲存中提示：用 fixed 定位，不佔排版空間，不影響寫字操作 */}
              {isSavingHighlights && (
                <span className="fixed bottom-4 right-4 z-50 text-[11px] text-muted-foreground bg-background/90 border border-border rounded px-2 py-1 shadow-sm animate-pulse pointer-events-none">
                  ✓ 儲存中...
                </span>
              )}
              {/* 螢光筆顏色選擇 */}
              {highlightMode && annotationMode === "highlighter" && HIGHLIGHT_COLORS.map(c => (
                <button
                  key={c.value}
                  onClick={() => setHighlightColor(c.value)}
                  className={`w-5 h-5 rounded-full border-2 transition-all ${
                    highlightColor === c.value
                      ? 'border-foreground scale-110'
                      : 'border-transparent hover:border-muted-foreground'
                  }`}
                  style={{ background: c.value }}
                  title={c.label}
                />
              ))}
              {/* 橡皮擦大小選擇：細/標準/粗 */}
              {highlightMode && annotationMode === "eraser" && (
                <div className="flex items-center gap-0.5 ml-1">
                  {[{ size: 15, label: '細' }, { size: 30, label: '標準' }, { size: 55, label: '粗' }].map(s => (
                    <button
                      key={s.size}
                      onClick={() => setEraserSize(s.size)}
                      className={`text-[10px] px-1.5 py-0.5 rounded font-medium transition-colors ${
                        eraserSize === s.size
                          ? 'bg-gray-400 text-white'
                          : 'text-muted-foreground hover:text-foreground hover:bg-background'
                      }`}
                      title={`橡皮擦${s.label}（${s.size}px）`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              )}
              {/* 橡皮擦顏色選擇：可選擇只擦特定顏色 */}
              {highlightMode && annotationMode === "eraser" && (
                <div className="flex items-center gap-0.5 ml-1">
                  <span className="text-[10px] text-muted-foreground mr-0.5">擦：</span>
                  {/* 全部 */}
                  <button
                    onClick={() => setEraserColor(null)}
                    className={`text-[10px] px-1.5 py-0.5 rounded font-medium transition-colors border ${
                      eraserColor === null
                        ? 'bg-gray-400 text-white border-gray-500'
                        : 'text-muted-foreground hover:text-foreground hover:bg-background border-transparent'
                    }`}
                    title="擦除全部顏色"
                  >全部</button>
                  {/* 各螢光筆顏色 */}
                  {HIGHLIGHT_COLORS.map(c => (
                    <button
                      key={c.value}
                      onClick={() => setEraserColor(c.value)}
                      className={`w-5 h-5 rounded-full border-2 transition-all ${
                        eraserColor === c.value
                          ? 'border-foreground scale-110'
                          : 'border-transparent hover:border-muted-foreground'
                      }`}
                      style={{ background: c.value }}
                      title={`只擦${c.label}`}
                    />
                  ))}
                  {/* 一般筆顏色 */}
                  {PEN_COLORS.map(c => (
                    <button
                      key={c.value}
                      onClick={() => setEraserColor(c.value)}
                      className={`w-5 h-5 rounded-full border-2 transition-all ${
                        eraserColor === c.value
                          ? 'border-foreground scale-110'
                          : 'border-transparent hover:border-muted-foreground'
                      }`}
                      style={{ background: c.value }}
                      title={`只擦${c.label}`}
                    />
                  ))}
                </div>
              )}
              {/* 一般筆粗細選擇 */}
              {highlightMode && annotationMode === "pen" && (
                <div className="flex items-center gap-0.5 ml-1">
                  {[{ size: 1, label: '細' }, { size: 2.5, label: '標準' }, { size: 5, label: '粗' }].map(s => (
                    <button
                      key={s.size}
                      onClick={() => { setPenLineWidth(s.size); localStorage.setItem('ibrain_pen_line_width', String(s.size)); }}
                      className={`text-[10px] px-1.5 py-0.5 rounded font-medium transition-colors ${
                        penLineWidth === s.size
                          ? 'bg-gray-700 text-white'
                          : 'text-muted-foreground hover:text-foreground hover:bg-background'
                      }`}
                      title={`筆${s.label}（${s.size}px）`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              )}
              {/* 一般筆顏色選擇 */}
              {highlightMode && annotationMode === "pen" && PEN_COLORS.map(c => (
                <button
                  key={c.value}
                  onClick={() => setPenColor(c.value)}
                  className={`w-5 h-5 rounded-full border-2 transition-all ${
                    penColor === c.value
                      ? 'border-foreground scale-110'
                      : 'border-transparent hover:border-muted-foreground'
                  }`}
                  style={{ background: c.value }}
                  title={c.label}
                />
              ))}
              {/* 幾何圖形顏色選擇（直線/矩形/橢圓） */}
              {highlightMode && (annotationMode === "line" || annotationMode === "rect" || annotationMode === "ellipse") && (
                <div className="flex items-center gap-0.5 ml-1">
                  {HIGHLIGHT_COLORS.concat(PEN_COLORS).map(c => (
                    <button
                      key={c.value}
                      onClick={() => setHighlightColor(c.value)}
                      className={`w-5 h-5 rounded-full border-2 transition-all ${
                        highlightColor === c.value ? 'border-foreground scale-110' : 'border-transparent hover:border-muted-foreground'
                      }`}
                      style={{ background: c.value }}
                      title={c.label}
                    />
                  ))}
                  <div className="flex items-center gap-0.5 ml-1">
                    {[{ size: 1.5, label: '細' }, { size: 3, label: '標準' }, { size: 6, label: '粗' }].map(s => (
                      <button
                        key={s.size}
                        onClick={() => setHighlightLineWidth(s.size)}
                        className={`text-[10px] px-1.5 py-0.5 rounded font-medium transition-colors ${
                          highlightLineWidth === s.size ? 'bg-blue-500 text-white' : 'text-muted-foreground hover:text-foreground hover:bg-background'
                        }`}
                      >{s.label}</button>
                    ))}
                  </div>
                </div>
              )}
              {/* 便利貼顏色選擇 */}
              {highlightMode && annotationMode === "sticky" && (
                <div className="flex items-center gap-0.5 ml-1">
                  {[
                    { value: '#FFFF99', label: '黃色' },
                    { value: '#FFD1DC', label: '粉色' },
                    { value: '#B5EAD7', label: '綠色' },
                    { value: '#C7CEEA', label: '藍色' },
                    { value: '#FFDAC1', label: '橙色' },
                  ].map(c => (
                    <button
                      key={c.value}
                      onClick={() => setStickyNoteColor(c.value)}
                      className={`w-5 h-5 rounded border-2 transition-all ${
                        stickyNoteColor === c.value ? 'border-foreground scale-110' : 'border-transparent hover:border-muted-foreground'
                      }`}
                      style={{ background: c.value }}
                      title={c.label}
                    />
                  ))}
                </div>
              )}
              {/* 清除本頁標記 */}
              {highlightMode && (pageHighlights[currentPage]?.length ?? 0) > 0 && (
                <button
                  onClick={() => {
                    if (confirm('清除本頁所有筆記標記？')) {
                      handleHighlightsChange([]);
                      if (bookId) clearHighlightsMutation.mutate({ bookId, pageNumber: currentPage });
                    }
                  }}
                  className="text-[10px] text-red-500 hover:text-red-700 px-1 whitespace-nowrap"
                  title="清除本頁標記"
                >
                  清除
                </button>
              )}
              {/* 清除本書所有標記（用於清除舊版格式資料） */}
              {highlightMode && bookId && Object.values(pageHighlights).some(m => m.length > 0) && (
                <button
                  onClick={() => {
                    if (confirm('清除本書所有頁的螢光筆和筆跡？此操作不可復原。')) {
                      setPageHighlights({});
                      clearAllHighlightsMutation.mutate({ bookId });
                    }
                  }}
                  className="text-[10px] text-red-600 hover:text-red-800 px-1 whitespace-nowrap border border-red-300 rounded"
                  title="清除本書所有頁的螢光筆和筆跡"
                >
                  清除全書
                </button>
              )}
              {/* 存到手稿按鈕：截取 PDF+筆跡合併圖存入智能手稿 */}
              {highlightMode && (
                <button
                  onClick={handleSaveAnnotationToManuscript}
                  disabled={saveToManuscriptLoading}
                  className="flex items-center gap-1 text-[10px] px-2 py-1 rounded-md font-medium transition-colors text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50 border border-emerald-300 whitespace-nowrap"
                  title="截取目前 PDF 頁面（含筆跡）存入智能手稿"
                >
                  {saveToManuscriptLoading ? (
                    <span className="animate-pulse">存入中...</span>
                  ) : (
                    <>
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" /></svg>
                      <span>存到手稿</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
         <div className="flex-1 overflow-hidden flex flex-col relative" style={{ minHeight: 0 }}>
           <PdfViewer
            url={pdfUrl}
            className="flex-1"
            showToolbar={false}
            externalPage={currentPage}
            onPageChange={(page) => setCurrentPage(page)}
            scale={pdfScale}
            watermark={watermarkSettings}
            voucherCode={studentWatermarkCode}
            captureTs={bookCaptureTs}
            onCapture={handleBookCapture}
            highlightMode={highlightMode}
            highlightColor={highlightColor}
            highlightLineWidth={highlightLineWidth}
            annotationMode={annotationMode}
            penColor={penColor}
            penLineWidth={penLineWidth}
             eraserSize={eraserSize}
             eraserColor={eraserColor}
             highlights={pageHighlights[currentPage] ?? []}
            onHighlightsChange={handleHighlightsChange}
            onUndo={handleUndo}
            isPanMode={isPanMode}
            onPanModeChange={setIsPanMode}
            stickyNoteColor={stickyNoteColor}
            onScaleChange={setPdfScale}
            onCaptureReady={(fn) => { pdfCanvasCaptureFnRef.current = fn; }}
            onDrawingCaptureReady={(fn) => { drawingCaptureFnRef.current = fn; }}
            isMaskMode={isMaskMode && isTabVisible('enable_answer_mask')}
            onMaskDrawn={(rect) => {
              if (!isTabVisible('enable_answer_mask')) return;
              const newMask = { id: `mask_${Date.now()}_${Math.random().toString(36).slice(2)}`, ...rect };
              const bookIdNum = parseInt(bookId ?? '0');
              const newMasks = [...(pageMasks[currentPage] ?? []), newMask];
              setPageMasks(prev => ({ ...prev, [currentPage]: newMasks }));
              saveMaskMutation.mutate({ bookId: bookIdNum, page: currentPage, masks: newMasks });
            }}
            maskOverlay={
              isTabVisible('enable_answer_mask') ? (
                <>
                  {(pageMasks[currentPage] ?? []).map(mask => (
                    <div
                      key={mask.id}
                      style={{
                        position: 'absolute',
                        left: `${mask.x}%`,
                        top: `${mask.y}%`,
                        width: `${mask.width}%`,
                        height: `${mask.height}%`,
                        backgroundColor: revealedMasks.has(mask.id) ? 'rgba(255,255,255,0.15)' : 'rgba(255, 255, 255, 1)',
                        border: revealedMasks.has(mask.id) ? '2px dashed rgba(100,100,100,0.5)' : '1.5px dashed rgba(150,150,150,0.7)',
                        borderRadius: '2px',
                        cursor: 'pointer',
                        transition: 'background-color 0.2s',
                        boxSizing: 'border-box',
                      }}
                      onClick={() => {
                        setRevealedMasks(prev => {
                          const next = new Set(prev);
                          if (next.has(mask.id)) next.delete(mask.id);
                          else next.add(mask.id);
                          return next;
                        });
                      }}
                      title={revealedMasks.has(mask.id) ? '點擊恢復遮住' : '點擊暫時揭開答案'}
                    >
                      {revealedMasks.has(mask.id) && (
                        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <span style={{ fontSize: '11px', color: '#666', background: 'rgba(255,255,255,0.9)', padding: '0 4px', borderRadius: '3px' }}>點擊恢復</span>
                        </div>
                      )}
                      {/* 選項字母標籤（遇到遮罩模式時顯示） */}
                      {isMaskMode && (
                      <button
                        style={{
                          position: 'absolute',
                          top: '-8px',
                          right: '-8px',
                          width: '18px',
                          height: '18px',
                          background: '#ef4444',
                          color: 'white',
                          border: 'none',
                          borderRadius: '50%',
                          fontSize: '12px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          lineHeight: 1,
                          pointerEvents: 'auto',
                          zIndex: 1,
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          const bookIdNum = parseInt(bookId ?? '0');
                          const newMasks = (pageMasks[currentPage] ?? []).filter(m => m.id !== mask.id);
                          setPageMasks(prev => ({ ...prev, [currentPage]: newMasks }));
                          saveMaskMutation.mutate({ bookId: bookIdNum, page: currentPage, masks: newMasks });
                        }}
                        title="刪除此遮罩"
                      >×</button>
                      )}
                    </div>
                  ))}
                </>
              ) : undefined
            }
          />

          {showPageTextDialog && (
            <div className="absolute top-0 right-0 bottom-0 z-30 w-full max-w-[420px] border-l border-border bg-background shadow-xl flex flex-col">
              <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-muted/50">
                <FileText className="w-4 h-4 text-primary" />
                <span className="text-sm font-semibold text-foreground">本頁文字層</span>
                <span className="text-xs text-muted-foreground">第 {currentPage} 頁</span>
                <div className="flex-1" />
                <button onClick={handleFetchPageFullText} className="text-xs px-2 py-1 rounded border border-border hover:bg-muted text-muted-foreground hover:text-foreground">
                  重新讀取
                </button>
                <button
                  onClick={() => { setShowPageTextDialog(false); setPageTextSelection(""); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                  title="關閉文字層"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {pageTextSelection && (
                <div className="border-b border-border bg-primary/5 px-3 py-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-muted-foreground">已選 {pageTextSelection.length} 字</span>
                    <button onMouseDown={(e) => e.preventDefault()} onClick={copyPageTextSelection} className="text-xs px-2 py-1 rounded border border-border bg-background hover:bg-muted text-foreground">
                      複製
                    </button>
                    {externalSearchButtons?.map((button: any) => (
                      <button
                        key={button.id}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => openPageTextExternalSearch(button)}
                        className="text-xs px-2 py-1 rounded border border-primary/30 bg-background text-primary hover:bg-primary/10"
                        title="會先複製選取文字，再依此按鈕設定開啟外部 AI/搜尋"
                      >
                        {button.icon ? `${button.icon} ` : ""}{button.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div ref={pageTextLayerRef} className="flex-1 overflow-y-auto p-4 text-sm leading-7 text-foreground select-text whitespace-pre-wrap">
                {isFetchingPageText ? (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>讀取文字中...</span>
                  </div>
                ) : (
                  pageFullText || "這一頁目前沒有可用文字。"
                )}
              </div>
            </div>
          )}

          {/* 底部浮動「查看筆記」按鈕已移除，改由頂部工具列統一處理 */}
        </div>
      </div>

      {/* PDF 圖片筆記浮動視窗畫板（僅 iPad 端使用，電腦端改用全域 FloatingNotepad） */}
      {pdfDrawingOpen && isTouchDevice && (
        <div
          className="fixed flex flex-col shadow-2xl border border-border rounded-lg overflow-hidden bg-background"
          style={{ left: noteWinPos.x, top: noteWinPos.y, width: noteWinSize.w, height: noteWinSize.h, minWidth: 400, minHeight: 400, maxHeight: 'calc(100vh - ' + noteWinPos.y + 'px - 10px)', zIndex: noteLayerZ }}
        >
          {/* 浮動視窗標題列（拖曳手柄） */}
          <div
            className="flex items-center gap-2 px-3 py-2 bg-muted/60 border-b border-border cursor-move select-none flex-shrink-0"
            onMouseDown={(e) => {
              noteWinDragRef.current = { startX: e.clientX, startY: e.clientY, origX: noteWinPos.x, origY: noteWinPos.y };
              const onMove = (ev: MouseEvent) => {
                if (!noteWinDragRef.current) return;
                const dx = ev.clientX - noteWinDragRef.current.startX;
                const dy = ev.clientY - noteWinDragRef.current.startY;
                const newX = noteWinDragRef.current.origX + dx;
                const newY = noteWinDragRef.current.origY + dy;
                // 限制不能拖出視窗外
                const clampedX = Math.max(0, Math.min(window.innerWidth - noteWinSize.w, newX));
                const clampedY = Math.max(0, Math.min(window.innerHeight - 60, newY));
                setNoteWinPos({ x: clampedX, y: clampedY });
              };
              const onUp = () => { noteWinDragRef.current = null; document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); document.body.style.userSelect = ''; };
              document.body.style.userSelect = 'none';
              document.addEventListener('mousemove', onMove);
              document.addEventListener('mouseup', onUp);
            }}
            onTouchStart={(e) => {
              // iPad 觸控拖曳：只在標題列上處理，不 stopPropagation 避免干擾畫板 pointer capture
              const touch = e.touches[0];
              noteWinDragRef.current = { startX: touch.clientX, startY: touch.clientY, origX: noteWinPos.x, origY: noteWinPos.y };
              const onTouchMove = (ev: TouchEvent) => {
                ev.preventDefault(); // 阻止頁面滾動
                ev.stopPropagation();
                if (!noteWinDragRef.current) return;
                const t = ev.touches[0];
                const dx = t.clientX - noteWinDragRef.current.startX;
                const dy = t.clientY - noteWinDragRef.current.startY;
                const newX = noteWinDragRef.current.origX + dx;
                const newY = noteWinDragRef.current.origY + dy;
                const clampedX = Math.max(0, Math.min(window.innerWidth - noteWinSize.w, newX));
                const clampedY = Math.max(0, Math.min(window.innerHeight - 60, newY));
                setNoteWinPos({ x: clampedX, y: clampedY });
              };
              const onTouchEnd = () => {
                noteWinDragRef.current = null;
                document.removeEventListener('touchmove', onTouchMove);
                document.removeEventListener('touchend', onTouchEnd);
              };
              document.addEventListener('touchmove', onTouchMove, { passive: false });
              document.addEventListener('touchend', onTouchEnd);
            }}
          >
            <span className="text-xs font-semibold text-foreground">✏️ 筆記畫板 — 第 {pdfDrawingPage} 頁</span>
            <div className="ml-auto flex items-center gap-1">
              {/* 置前/置後按鈕 */}
              <button
                className={`text-xs px-2 py-0.5 rounded transition-colors ${
                  noteLayer === 'front' ? 'bg-blue-600 text-white' : 'hover:bg-muted text-muted-foreground hover:text-foreground'
                }`}
                title={noteLayer === 'front' ? '已置前（點擊恢復預設）' : '置前（顯示在影片視窗上方）'}
                onClick={() => setNoteLayer(v => v === 'front' ? 'base' : 'front')}
                onTouchEnd={(e) => { e.preventDefault(); e.stopPropagation(); setNoteLayer(v => v === 'front' ? 'base' : 'front'); }}
              >置前</button>
              <button
                className={`text-xs px-2 py-0.5 rounded transition-colors ${
                  noteLayer === 'back' ? 'bg-zinc-500 text-white' : 'hover:bg-muted text-muted-foreground hover:text-foreground'
                }`}
                title={noteLayer === 'back' ? '已置後（點擊恢復預設）' : '置後（顯示在影片視窗下方）'}
                onClick={() => setNoteLayer(v => v === 'back' ? 'base' : 'back')}
                onTouchEnd={(e) => { e.preventDefault(); e.stopPropagation(); setNoteLayer(v => v === 'back' ? 'base' : 'back'); }}
              >置後</button>
              {!isTouchDevice && (
              <button
                className="text-xs px-2 py-0.5 rounded hover:bg-muted text-muted-foreground"
                title="預設大小"
                onClick={() => { const maxH = Math.max(400, window.innerHeight - noteWinPos.y - 10); setNoteWinSize({ w: 620, h: Math.min(880, maxH) }); }}
              >↺ 預設大小</button>
              )}
              <button
                className="w-9 h-9 flex items-center justify-center rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                style={{ touchAction: 'manipulation' }}
                title="關閉"
                onClick={() => setShowDrawingCloseConfirm(true)}
                onTouchEnd={(e) => { e.preventDefault(); e.stopPropagation(); setShowDrawingCloseConfirm(true); }}
              >×</button>
            </div>
          </div>
          {/* 右下角大小拖曳 */}
          <div
            className="absolute bottom-0 right-0 w-4 h-4 cursor-se-resize z-10"
            style={{ background: 'transparent' }}
            onMouseDown={(e) => {
              e.stopPropagation();
              noteWinResizeRef.current = { startX: e.clientX, startY: e.clientY, origW: noteWinSize.w, origH: noteWinSize.h };
              const onMove = (ev: MouseEvent) => {
                if (!noteWinResizeRef.current) return;
                const dw = ev.clientX - noteWinResizeRef.current.startX;
                const dh = ev.clientY - noteWinResizeRef.current.startY;
                const newW = Math.max(400, noteWinResizeRef.current.origW + dw);
                const newH = Math.max(400, Math.min(window.innerHeight - noteWinPos.y - 10, noteWinResizeRef.current.origH + dh));
                setNoteWinSize({ w: newW, h: newH });
              };
              const onUp = () => { noteWinResizeRef.current = null; document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); document.body.style.userSelect = ''; };
              document.body.style.userSelect = 'none';
              document.addEventListener('mousemove', onMove);
              document.addEventListener('mouseup', onUp);
            }}
          />
          <div className="flex-1 flex flex-col" style={{ minHeight: 0, overflow: 'hidden' }}>
          <DrawingCanvas
            key={pdfDrawingKey}
            saveTriggerRef={drawingSaveTriggerRef}
            backgroundImage={pdfDrawingBg ?? undefined}
            backgroundFit="contain"
            initialPagesJson={pdfDrawingJson}
            initialScreenshot={pdfDrawingInitialScreenshot ?? undefined}
            appendScreenshot={pdfDrawingAppendScreenshot}
            noteMode={true}
            submitLabel="完成並關閉"
            saveLabel="儲存筆記"
            isSaving={savePdfImageNoteMutation.isPending}
            onSave={(imageDataUrl, pagesJson) => handlePdfDrawingSave(imageDataUrl, pagesJson)}
            onSubmit={(imageDataUrl, pagesJson) => {
              // 先儲存，等 mutation 完成再關閉（避免元件被卸載導致中斷）
              if (!bookId) { handlePdfDrawingClose(); return; }
              savePdfImageNoteMutation.mutate(
                {
                  bookId,
                  pageNumber: pdfDrawingPage,
                  imageDataUrl,
                  drawingJson: pagesJson,
                  overwriteId: pdfDrawingNoteId ?? undefined,
                  chapterName: selectedChapterTitle ?? undefined,
                  ...(pdfDrawingBg
                    ? pdfDrawingBg.startsWith('data:')
                      ? { backgroundImageDataUrl: pdfDrawingBg }
                      : { backgroundImageUrl: pdfDrawingBg }
                    : {}),
                },
                { onSettled: () => handlePdfDrawingClose() }
              );
              setPdfDrawingJson(pagesJson);
            }}
            onCancel={handlePdfDrawingClose}
            onPasteOcr={(base64, onResult) => {
              // 貼上截圖選擇 OCR：辨識文字带插入畫板（不是問答框）
              ocrImageMutation.mutate(
                { imageBase64: base64, bookTitle: selectedBook?.title },
                { onSuccess: (data) => { if (data.text) onResult(data.text); } }
              );
            }}
            onNewNote={handlePdfDrawingNewNote}
            onDeleteNote={pdfDrawingNoteId ? () => {
              deletePdfImageNoteMutation.mutate(
                { id: pdfDrawingNoteId },
                { onSettled: () => handlePdfDrawingClose() }
              );
            } : undefined}
            onLoadBackground={() => {
              // 重新截取當前 PDF 頁面作為背景
              // 策略：若縮放不是 100%，先重置縮放，再透過 captureTs 觸發（等待 onRenderSuccess）
              // 若已是 100%，直接觸發截圖
              setPendingDrawingCapture(true);
              const scaleWas = pdfScale;
              const needScaleReset = Math.round(scaleWas * 100) !== 100;
              if (needScaleReset) {
                // 縮放重置後，PdfViewer 會重新渲染，onRenderSuccess 會觸發 pendingCapture
                pendingScaleRestoreRef.current = null; // 不需要還原（載入背景後不用還原縮放）
                setPdfScale(1.0);
                // 給 React 一個 tick 更新 scale prop，再觸發截圖（PdfViewer 的 pendingCaptureRef 會等 onRenderSuccess）
                setTimeout(() => setBookCaptureTs(Date.now()), 50);
              } else {
                // 已是 100%，直接截圖
                setBookCaptureTs(Date.now());
              }
            }}
          />
          </div>
        </div>
      )}

      {/* 筆記畫板關閉確認對話框（僅 iPad 端） */}
      {showDrawingCloseConfirm && isTouchDevice && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40" onClick={() => setShowDrawingCloseConfirm(false)}>
          <div className="bg-white dark:bg-zinc-800 rounded-xl shadow-xl p-5 flex flex-col gap-3 min-w-[260px] max-w-[320px]" onClick={e => e.stopPropagation()}>
            <p className="text-sm font-semibold text-center">離開前要儲存嗎？</p>
            <p className="text-xs text-muted-foreground text-center">未儲存的筆記將會遺失</p>
            <div className="flex gap-2 mt-1">
              <button
                className="flex-1 py-2 text-sm font-medium rounded-lg bg-blue-500 hover:bg-blue-600 text-white transition-colors"
                onClick={() => {
                  setShowDrawingCloseConfirm(false);
                  if (drawingSaveTriggerRef.current) {
                    drawingSaveTriggerRef.current();
                  }
                  handlePdfDrawingClose();
                }}
              >
                💾 儲存離開
              </button>
              <button
                className="flex-1 py-2 text-sm font-medium rounded-lg border border-red-300 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors"
                onClick={() => { setShowDrawingCloseConfirm(false); handlePdfDrawingClose(); }}
              >
                不儲存離開
              </button>
            </div>
            <button className="text-xs text-muted-foreground hover:underline text-center" onClick={() => setShowDrawingCloseConfirm(false)}>取消</button>
          </div>
        </div>
      )}

      {/* 右側 AI 問答面板 */}
      {showChat && (
        <>
          <div className="border-l border-border flex flex-col bg-background" style={{ flex: chatFlex, minWidth: 0, minHeight: 0 }}>
            {/* 問答標頭 */}
            <div className="px-3 py-2 border-b border-border bg-muted/30 flex-shrink-0">
              <div className="flex items-center gap-2">
                <Bot className="w-4 h-4 text-primary" />
                <span className="text-xs font-semibold text-foreground">AI 問答</span>
                {selectedChapterTitle && (
                  <span className="text-[10px] px-1.5 py-0.5 bg-primary/10 text-primary rounded-full truncate max-w-[100px]" title={selectedChapterTitle}>{selectedChapterTitle}</span>
                )}
                <div className="ml-auto flex items-center gap-1">
                  <span className="text-[10px] text-muted-foreground">第 {currentPage} 頁</span>
                  <button
                    onClick={() => handleFontSizeChange(-1)}
                    disabled={localFontSize <= 12}
                    className="text-[10px] px-1 py-0.5 rounded hover:bg-muted disabled:opacity-30 text-muted-foreground hover:text-foreground"
                    title="縮小字體"
                  >A-</button>
                  <span className="text-[10px] text-muted-foreground w-4 text-center">{localFontSize}</span>
                  <button
                    onClick={() => handleFontSizeChange(1)}
                    disabled={localFontSize >= 18}
                    className="text-[10px] px-1 py-0.5 rounded hover:bg-muted disabled:opacity-30 text-muted-foreground hover:text-foreground"
                    title="放大字體"
                  >A+</button>
                </div>
                {chatMessages.length > 0 && (
                  <button className="text-[10px] text-muted-foreground hover:text-destructive" onClick={() => { setChatMessages([]); setChatSessionId(undefined); }}>清空</button>
                )}
              </div>
              {!selectedChapterTitle && (
                <p className="text-[10px] text-muted-foreground mt-1">點擊左側章節可限定提問範圍</p>
              )}
            </div>

            {/* 訊息區 */}
            <div className="flex-1 overflow-y-auto p-3 space-y-3" style={{ fontSize: `${localFontSize}px` }}>
              {chatMessages.length === 0 && (
                <div className="text-center py-8 text-muted-foreground">
                  <Bot className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p className="text-xs">邊看 PDF 邊問 AI</p>
                  <p className="text-[10px] mt-1 text-muted-foreground/70">可複製文字、貼上圖片後提問</p>
                </div>
              )}
              {chatMessages.map((msg, idx) => (
                <div key={idx} className={`flex gap-2 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  {msg.role === 'assistant' && <Bot className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />}
                  <div className="flex flex-col gap-1 max-w-[85%]">
                    <div className={`rounded-2xl px-3 py-2 leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-primary text-white rounded-br-sm'
                        : 'bg-muted text-foreground rounded-bl-sm'
                    }`}>
                      {msg.content === '__loading__'
                        ? <Loader2 className="w-4 h-4 animate-spin" />
                        : msg.role === 'assistant'
                          ? (() => {
                              // 簡答/詳解切換：計算简答（前 3 行或 200 字）
                              const lines = msg.content.split('\n');
                              const shortLines = lines.slice(0, 3);
                              const shortText = shortLines.join('\n');
                              const isLong = msg.content.length > 200 || lines.length > 3;
                              const isExpanded = expandedMsgs.has(idx);
                              return (
                                <>
                                  <Streamdown>{isLong && !isExpanded ? shortText + '...' : msg.content}</Streamdown>
                                  {isLong && (
                                    <button
                                      className="mt-1 text-[10px] text-primary hover:underline flex items-center gap-0.5"
                                      onClick={() => setExpandedMsgs(prev => {
                                        const next = new Set(prev);
                                        if (next.has(idx)) next.delete(idx); else next.add(idx);
                                        return next;
                                      })}
                                    >
                                      {isExpanded ? '▲ 收起詳解' : '▼ 展開詳解'}
                                    </button>
                                  )}
                                </>
                              );
                            })()
                          : <>
                              {msg.imageUrls && msg.imageUrls.length > 0 && (
                                <div className="flex gap-1 mb-1 flex-wrap">
                                  {msg.imageUrls.map((url, i) => (
                                    <img key={i} src={url} alt="" className="h-16 rounded-lg object-contain border border-white/20" />
                                  ))}
                                </div>
                              )}
                              <Streamdown>{msg.content}</Streamdown>
                            </>
                      }
                    </div>
                    {msg.role === 'assistant' && msg.content !== '__loading__' && (
                      <button
                        className={`self-start flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border transition-colors ${
                          savedBookMsgIds.has(idx)
                            ? 'border-primary/30 text-primary bg-primary/5 cursor-default'
                            : 'border-border text-muted-foreground hover:text-primary hover:border-primary/50'
                        }`}
                        disabled={savedBookMsgIds.has(idx) || saveBookNoteMutation.isPending}
                        onClick={() => {
                          const question = idx > 0 ? chatMessages[idx - 1]?.content : undefined;
                          saveBookNoteMutation.mutate({
                            bookId,
                            chapterId: selectedChapterId ?? null,
                            title: question?.slice(0, 30) ?? '智能書本筆記',
                            question: question,
                            content: msg.content,
                            folderName: '智能書本',
                            _msgIdx: idx,
                          } as any);
                        }}
                      >
                        {savedBookMsgIds.has(idx) ? '✓ 已收藏' : '+ 收藏到筆記'}
                      </button>
                    )}
                    {/* 考題卡片（「這頁有考題嗎？」） */}
                    {msg.role === 'assistant' && msg.quizData && (
                      <div className="mt-1 w-full">
                        {/* 等待選擇出題數：顯示 3/5/10 選項 */}
                        {msg.quizData.pendingLimit ? (
                          <div className="p-3 border border-border rounded-xl bg-card space-y-2">
                            <p className="text-sm font-medium">
                              共 {msg.quizData.totalCount} 道相關考題
                              {msg.quizData.sessionTitle ? `（${msg.quizData.sessionTitle}）` : ''}
                              ，要出幾題？
                            </p>
                            <div className="flex gap-2">
                              {[3, 5, 10].filter(n => n <= msg.quizData!.totalCount).map(n => (
                                <button
                                  key={n}
                                  onClick={() => handleSelectQuizLimit(idx, n)}
                                  className="flex-1 py-2 rounded-lg text-sm font-medium border border-primary text-primary hover:bg-primary/10"
                                >
                                  {n} 題
                                </button>
                              ))}
                              {/* 如果題數少於 3，直接顯示全部 */}
                              {msg.quizData.totalCount < 3 && (
                                <button
                                  onClick={() => handleSelectQuizLimit(idx, msg.quizData!.totalCount)}
                                  className="flex-1 py-2 rounded-lg text-sm font-medium border border-primary text-primary hover:bg-primary/10"
                                >
                                  全部 {msg.quizData.totalCount} 題
                                </button>
                              )}
                            </div>
                          </div>
                        ) : msg.quizData.questions.length === 0 ? (
                          <div className="text-xs px-1 space-y-2">
                            <p className="text-muted-foreground">{msg.content}</p>
                            {msg.quizData.examPoints && msg.quizData.examPoints.length > 0 && (
                              <div className="mt-2 space-y-1.5">
                                {msg.quizData.examPoints.map((pt, idx) => (
                                  <div key={idx} className="flex gap-2 items-start bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
                                    <span className="shrink-0 w-5 h-5 rounded-full bg-amber-400 text-white text-[10px] font-bold flex items-center justify-center mt-0.5">{idx + 1}</span>
                                    <div>
                                      <p className="font-semibold text-amber-800 dark:text-amber-300">{pt.title}</p>
                                      <p className="text-muted-foreground text-[11px] mt-0.5">{pt.description}</p>
                                    </div>
                                  </div>
                                ))}
                                <p className="text-[11px] text-muted-foreground pt-1">💡 以上為 AI 根據章節內容推測的可能考點，供複習參考。</p>
                              </div>
                            )}
                          </div>
                        ) : (
                          <QuizCardGroup
                            questions={msg.quizData.questions}
                            solveBookId={msg.quizData.solveBookId}
                            solveBookTitle={msg.quizData.solveBookTitle}
                            sessionTitle={msg.quizData.sessionTitle}
                            matchMethod={msg.quizData.matchMethod}
                            bookId={bookId}
                            chapterId={selectedChapterId ?? undefined}
                            onViewInSolveTab={(sessionId, solveBookId, questionId) => { onSwitchToSolveTab?.(sessionId, solveBookId, questionId); }}
                          />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            {/* 待傳圖片預覽 */}
            {splitPendingImages.length > 0 && (
              <div className="px-3 pt-2 flex gap-2 flex-wrap flex-shrink-0">
                {splitPendingImages.map((img, i) => (
                  <div key={i} className="relative">
                    <img src={img} alt="" className="h-14 rounded-lg object-contain border border-border" />
                    <button
                      className="absolute -top-1 -right-1 w-4 h-4 bg-destructive text-white rounded-full text-[10px] flex items-center justify-center"
                      onClick={() => setSplitPendingImages(prev => prev.filter((_, idx) => idx !== i))}
                    >×</button>
                  </div>
                ))}
              </div>
            )}

            {/* 快捷按鈕 */}
            <div className="px-3 pt-2 pb-1 flex gap-1.5 flex-wrap flex-shrink-0">
              {[
                { label: '整理這頁重點', q: `請幫我整理第 ${currentPage} 頁的重點內容`, quickType: 'summary', configKey: 'showSummary', defaultOn: true },
                { label: '用例子解釋', q: `請用實際案例解釋第 ${currentPage} 頁的內容`, quickType: 'example', configKey: 'showExample', defaultOn: true },
              ].filter(({ configKey, defaultOn }) => isQuickBtnVisible(configKey, defaultOn)).map(({ label, q, quickType }) => (
                <button
                  key={label}
                  className="text-xs px-2.5 py-1 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 transition-colors disabled:opacity-40 whitespace-nowrap font-medium"
                  disabled={isAsking}
                  onClick={async () => {
                    setChatInput("");
                    const displayContent = q;
                    setChatMessages(prev => [...prev,
                      { role: 'user', content: displayContent, createdAt: Date.now() },
                      { role: 'assistant', content: '__loading__', createdAt: Date.now() }
                    ]);
                    setIsAsking(true);
                    const history = chatMessages.filter(m => m.content !== '__loading__').slice(-6).map(m => ({ role: m.role, content: m.content }));
                    // 靜默預擷取前後頁快取（不顯示結果，就存資料庫）
                    const pagesToPrefetch = [currentPage - 1, currentPage, currentPage + 1].filter(p => p > 0);
                    pagesToPrefetch.forEach(p => {
                      getPageFullTextMutation.mutate({ bookId, page: p });
                    });
                    // 如果是「整理這頁重點」，同時從預生成 lessonPoints 讀取考點
                    if (quickType === 'summary' && selectedChapterId) {
                      try {
                        const lpResult = await utils.smartBookAdmin.getChapterLessonPoints.fetch({ chapterId: selectedChapterId });
                        if (lpResult.total > 0) {
                          // 將考點附加到問題內容中，讓 AI 可以參考
                          const examHints = lpResult.points.map((p, i) => `${i + 1}. ${p.explanation}${p.hint ? `（提示：${p.hint}）` : ''}`).join('\n');
                          const enhancedQ = `${q}\n\n【本章預生成考點供參考】\n${examHints}`;
                          splitAskMutation.mutate({ bookId, question: enhancedQ, sessionId: chatSessionId, history, chapterId: selectedChapterId, currentPage, quickType });
                          return;
                        }
                      } catch { /* 讀取失敗不影響主要功能 */ }
                    }
                    splitAskMutation.mutate({ bookId, question: displayContent, sessionId: chatSessionId, history, chapterId: selectedChapterId, currentPage, quickType });
                  }}
                >{label}</button>
              ))}
              {/* 整理整章重點按鈕（只在 enable_chapter_summary_btn 開啟時顯示） */}
              {isTabVisible('enable_chapter_summary_btn') && selectedChapterId && (
                <button
                  className={`text-xs px-2.5 py-1 rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap font-medium border ${
                    isChapterSummaryOpen
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border-emerald-300'
                  }`}
                  disabled={isLoadingChapterSummary}
                  onClick={async () => {
                    if (isChapterSummaryOpen) {
                      setIsChapterSummaryOpen(false);
                      return;
                    }
                    setIsLoadingChapterSummary(true);
                    try {
                      const history = chatMessages.filter(m => m.content !== '__loading__').slice(-4).map(m => ({ role: m.role, content: m.content }));
                      const q = `請幫我整理這一章節的所有重點，包含重要概念、公式、定義和考試重點，請用清晰的標題和条列方式呈現`;
                      setChatMessages(prev => [...prev,
                        { role: 'user', content: q, createdAt: Date.now() },
                        { role: 'assistant', content: '__loading__', createdAt: Date.now() }
                      ]);
                      setIsAsking(true);
                      splitAskMutation.mutate({ bookId, question: q, sessionId: chatSessionId, history, chapterId: selectedChapterId, currentPage, quickType: 'chapter_summary' });
                    } finally {
                      setIsLoadingChapterSummary(false);
                    }
                  }}
                >
                  {isLoadingChapterSummary ? <Loader2 className="w-3 h-3 animate-spin inline mr-1" /> : '📝 '}
                  整理整章重點
                </button>
              )}
              {/* 本章有考題？按鈕 */}
              {isQuickBtnVisible('showChapterQuiz', true) && (
              <button
                className="text-xs px-2.5 py-1 rounded-lg bg-purple-100 text-purple-700 hover:bg-purple-200 transition-colors disabled:opacity-40 whitespace-nowrap font-medium border border-purple-200"
                disabled={isAsking || isLoadingQuiz || isLoadingChapterQuiz}
                onClick={() => selectedChapterId ? handleFetchBookChapterQuiz() : handleFetchPageQuiz('chapter')}
              >
                {isLoadingChapterQuiz ? <Loader2 className="w-3 h-3 animate-spin inline mr-1" /> : '📖 '}
                本章有考題？
              </button>
              )}
              {/* 📝 解析第＿題按鈕 */}
              {isQuickBtnVisible('showSolveQuestion', false) && (
              <button
                className={`text-xs px-2.5 py-1 rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap font-medium border ${
                  isSolveQuestionOpen
                    ? 'bg-orange-500 text-white border-orange-500'
                    : 'bg-orange-50 text-orange-700 hover:bg-orange-100 border-orange-200'
                }`}
                disabled={isAsking || isSolvingQuestion}
                onClick={() => {
                  setIsSolveQuestionOpen(v => !v);
                  if (isKeywordSearchOpen) setIsKeywordSearchOpen(false);
                  setSolveQuestionNumber('');
                }}
              >
                {isSolvingQuestion ? <Loader2 className="w-3 h-3 animate-spin inline mr-1" /> : '📝 '}
                解析第＿題
              </button>
              )}
              {/* 🔍 關鍵字找考題按鈕 */}
              {isQuickBtnVisible('showKeywordSearch', true) && (
              <button
                className={`text-xs px-2.5 py-1 rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap font-medium border ${
                  isKeywordSearchOpen
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-teal-50 text-teal-700 hover:bg-teal-100 border-teal-200'
                }`}
                disabled={isAsking || isLoadingKeywordQuiz}
                onClick={() => {
                  setIsKeywordSearchOpen(v => !v);
                  if (!isKeywordSearchOpen) setTimeout(() => keywordInputRef.current?.focus(), 100);
                }}
              >
                {isLoadingKeywordQuiz ? <Loader2 className="w-3 h-3 animate-spin inline mr-1" /> : '🔍 '}
                關鍵字找考題
              </button>
              )}
              {/* 自訂快捷按鈕 */}
              {customQuickButtons.map((btn: any) => (
                <button
                  key={btn.id}
                  className="text-xs px-2.5 py-1 rounded-lg bg-indigo-100 text-indigo-700 hover:bg-indigo-200 transition-colors disabled:opacity-40 whitespace-nowrap font-medium border border-indigo-200"
                  disabled={isAsking}
                  onClick={() => handleCustomBtnClick(btn)}
                >{btn.label}</button>
              ))}
            </div>
            {/* 解析第＿題數字鍵盤 */}
            {isSolveQuestionOpen && (
              <div className="px-3 pb-2 flex-shrink-0">
                <div className="rounded-xl border border-orange-200 bg-orange-50/60 p-2.5 space-y-2">
                  <div className="text-xs text-orange-700 font-medium">📝 解析第幾題？請輸入題號</div>
                  {/* 顯示目前輸入的題號 */}
                  <div className="flex items-center gap-2">
                    <div className="flex-1 text-center text-2xl font-bold text-orange-700 bg-white rounded-lg border border-orange-200 py-2 min-h-[44px]">
                      {solveQuestionNumber || <span className="text-orange-300 text-base">---</span>}
                    </div>
                    <button
                      className="text-xs text-muted-foreground hover:text-destructive px-2 py-1"
                      onClick={() => setSolveQuestionNumber(prev => prev.slice(0, -1))}
                    >← 刪除</button>
                  </div>
                  {/* 數字鍵盤 */}
                  <div className="grid grid-cols-3 gap-1">
                    {['1','2','3','4','5','6','7','8','9','empty','0','del'].map((num, idx) => (
                      num === 'empty' ? (
                        <div key={`numpad-empty`} />
                      ) : num === 'del' ? (
                        <button
                          key={`numpad-del`}
                          className="py-1.5 rounded-lg bg-orange-100 text-orange-700 text-xs font-medium hover:bg-orange-200 transition-colors"
                          onClick={() => setSolveQuestionNumber(prev => prev.slice(0, -1))}
                        >←</button>
                      ) : (
                        <button
                          key={`numpad-${num}`}
                          className="py-1.5 rounded-lg bg-white border border-orange-200 text-orange-800 font-bold text-sm hover:bg-orange-50 transition-colors"
                          onClick={() => setSolveQuestionNumber(prev => prev.length < 3 ? prev + num : prev)}
                        >{num}</button>
                      )
                    ))}
                  </div>
                  {/* 確認按鈕 */}
                  <button
                    className="w-full py-2 rounded-lg bg-orange-500 text-white font-medium text-sm hover:bg-orange-600 transition-colors disabled:opacity-40"
                    disabled={!solveQuestionNumber || isSolvingQuestion || isAsking}
                    onClick={() => {
                      if (!solveQuestionNumber) return;
                      const qNum = parseInt(solveQuestionNumber, 10);
                      const userMsg = `請幫我解析第 ${qNum} 題`;
                      setIsSolveQuestionOpen(false);
                      setSolveQuestionNumber('');
                      setChatMessages(prev => [...prev,
                        { role: 'user', content: userMsg, createdAt: Date.now() },
                        { role: 'assistant', content: '__loading__', createdAt: Date.now() }
                      ]);
                      setIsAsking(true);
                      setIsSolvingQuestion(true);
                      const history = chatMessages.filter(m => m.content !== '__loading__').slice(-6).map(m => ({ role: m.role, content: m.content }));
                      splitAskMutation.mutate(
                        { bookId, question: userMsg, sessionId: chatSessionId, history, chapterId: selectedChapterId, currentPage, quickType: 'solve_question' },
                        { onSettled: () => setIsSolvingQuestion(false) }
                      );
                    }}
                  >
                    {isSolvingQuestion ? <Loader2 className="w-4 h-4 animate-spin inline mr-1" /> : null}
                    解析第 {solveQuestionNumber || '?'} 題
                  </button>
                </div>
              </div>
            )}
            {/* 關鍵字搜尋輸入框 */}
            {isKeywordSearchOpen && (
              <div className="px-3 pb-2 flex-shrink-0">
                <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-2.5 space-y-2">
                  <div className="text-xs text-teal-700 font-medium">🔍 關鍵字找考題（支援貼上截圖）</div>
                  {/* 截圖預覽 */}
                  {keywordImage && (
                    <div className="flex items-center gap-2">
                      <img src={keywordImage} alt="截圖" className="h-12 rounded-lg object-contain border border-teal-200" />
                      {isExtractingKeywords && (
                        <span className="text-xs text-teal-600 flex items-center gap-1">
                          <Loader2 className="w-3 h-3 animate-spin" /> AI 提取關鍵字中…
                        </span>
                      )}
                      <button
                        className="text-xs text-muted-foreground hover:text-destructive"
                        onClick={() => { setKeywordImage(null); }}
                      >× 移除</button>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      ref={keywordInputRef}
                      type="text"
                      className="flex-1 text-xs rounded-lg border border-teal-200 bg-white px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-teal-400/30"
                      placeholder="輸入關鍵字（用逗號分隔）或貼上截圖..."
                      value={keywordInput}
                      onChange={e => setKeywordInput(e.target.value)}
                      onPaste={handleKeywordImagePaste}
                      onKeyDown={e => { if (e.key === 'Enter') handleKeywordSearch(); }}
                      disabled={isExtractingKeywords}
                    />
                    <button
                      className="px-3 py-1.5 bg-teal-600 text-white rounded-lg text-xs font-medium hover:bg-teal-700 disabled:opacity-50 whitespace-nowrap"
                      onClick={handleKeywordSearch}
                      disabled={isExtractingKeywords || !keywordInput.trim()}
                    >搜尋</button>
                    <button
                      className="px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground"
                      onClick={() => { setIsKeywordSearchOpen(false); setKeywordInput(''); setKeywordImage(null); }}
                    >關閉</button>
                  </div>
                  <div className="text-[10px] text-teal-500">提示：可直接貼上截圖，AI 自動提取關鍵字</div>
                </div>
              </div>
            )}
            {/* ABCD 互動對話框 */}
            {abcdDialogBtn && (
              <div className="px-3 pb-2 flex-shrink-0">
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="text-xs text-indigo-700 font-medium">{abcdDialogBtn.abcdLabel || '請選擇正確答案並輸入題號'}</div>
                    <button className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setAbcdDialogBtn(null)}>關閉</button>
                  </div>
                  {/* 題號輸入 */}
                  <div>
                    <div className="text-xs text-indigo-600 mb-1">第幾題？</div>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 text-center text-2xl font-bold text-indigo-700 bg-white rounded-lg border border-indigo-200 py-2 min-h-[44px]">
                        {abcdQuestionNum || <span className="text-indigo-300 text-base">---</span>}
                      </div>
                      <button className="text-xs text-muted-foreground hover:text-destructive px-2 py-1" onClick={() => setAbcdQuestionNum('')}>清除</button>
                    </div>
                    <div className="grid grid-cols-5 gap-1 mt-1">
                      {['1','2','3','4','5','6','7','8','9','0'].map(n => (
                        <button key={n} className="py-2 rounded-lg bg-white border border-indigo-200 text-sm font-medium text-indigo-700 hover:bg-indigo-100 active:bg-indigo-200"
                          onClick={() => setAbcdQuestionNum(prev => prev.length < 3 ? prev + n : prev)}>{n}</button>
                      ))}
                    </div>
                  </div>
                  {/* ABCD 選項 */}
                  <div>
                    <div className="text-xs text-indigo-600 mb-1">正確答案？</div>
                    <div className="flex gap-2">
                      {['A','B','C','D'].map(opt => (
                        <button key={opt}
                          className={`flex-1 py-2 rounded-lg text-sm font-bold border transition-colors ${
                            abcdAnswer === opt
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                          }`}
                          onClick={() => setAbcdAnswer(opt)}>{opt}</button>
                      ))}
                    </div>
                  </div>
                  <button
                    className="w-full py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
                    disabled={!abcdQuestionNum || !abcdAnswer}
                    onClick={handleAbcdConfirm}
                  >發送給 AI 解析</button>
                </div>
              </div>
            )}
            {/* 文字輸入對話框 */}
            {textDialogBtn && (
              <div className="px-3 pb-2 flex-shrink-0">
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="text-xs text-indigo-700 font-medium">{textDialogBtn.textLabel || '請輸入內容'}</div>
                    <button className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setTextDialogBtn(null)}>關閉</button>
                  </div>
                  <input
                    type="text"
                    className="w-full text-xs rounded-lg border border-indigo-200 bg-white px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-400/30"
                    placeholder="請輸入..."
                    value={textDialogInput}
                    onChange={e => setTextDialogInput(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') handleTextInputConfirm(); }}
                    autoFocus
                  />
                  <button
                    className="w-full py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
                    disabled={!textDialogInput.trim()}
                    onClick={handleTextInputConfirm}
                  >發送給 AI</button>
                </div>
              </div>
            )}
            {/* 輸入區 */}
            <div className="p-3 border-t border-border flex-shrink-0">
              <div className="flex gap-2 items-end">
                <button
                  className="flex-shrink-0 w-7 h-7 rounded-lg text-muted-foreground hover:text-primary hover:bg-muted flex items-center justify-center disabled:opacity-40"
                  onClick={() => splitFileInputRef.current?.click()}
                  disabled={splitPendingImages.length >= 2}
                  title="上傳圖片"
                >
                  <ImageIcon className="w-4 h-4" />
                </button>
                <textarea
                  className="flex-1 resize-none rounded-xl border border-border bg-background px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
                  rows={2}
                  placeholder={splitPendingImages.length > 0 ? "描述圖片問題或直接送出..." : "問 AI 問題（支援貼上圖片）..."}
                  value={chatInput}
                  onChange={e => setChatInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSplitSend(); } }}
                  onPaste={handleSplitPaste}
                  disabled={isAsking}
                />
                <button
                  className="flex-shrink-0 w-8 h-8 rounded-xl bg-primary text-white flex items-center justify-center disabled:opacity-50"
                  onTouchEnd={(e) => { e.preventDefault(); handleSplitSend(); }}
                  onClick={handleSplitSend}
                  disabled={isAsking || (!chatInput.trim() && splitPendingImages.length === 0)}
                >
                  {isAsking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>
        </>
      )}

            {/* 擷取全文快取已静默存入資料庫，不顯示給學生 */}
      {/* 截圖裁切強式視窗 */}
      {bookScreenshotSrc && (
        <ImageEditorModal
          src={bookScreenshotSrc}
          showActionChoice={true}
          onConfirm={async (editedDataUrl, action) => {
            setBookScreenshotSrc(null);
            if (action === 'note') {
              // 匠入手寫筆記：檢查該頁是否已有筆記
              if (bookId && pdfNotePages.includes(currentPage)) {
                // 有既有筆記：查詢筆記資料
                try {
                  const notes = await utils.pdfImageNotes.getByPage.fetch({ bookId, pageNumber: currentPage });
                  if (notes.length > 0) {
                    const latest = notes[0];
                    // 解析現有筆記頁數
                    let existingPageCount = 1;
                    try {
                      if (latest.drawingJson) {
                        const pages = JSON.parse(latest.drawingJson);
                        if (Array.isArray(pages)) existingPageCount = pages.length;
                      }
                    } catch { /* 解析失敗，預設 1 頁 */ }

                    if (existingPageCount < 5) {
                      // 未滿 5 頁：插入截圖到現有筆記最後一頁
                      const bgUrl = (latest as any).backgroundImageUrl;
                      if (pdfDrawingOpen && pdfDrawingPage === currentPage) {
                        // 畫板已開啟且是同一頁：直接 appendScreenshot，不重新挂載
                        setPdfDrawingAppendScreenshot(editedDataUrl);
                      } else {
                        // 畫板未開啟：先開啟並載入 JSON，再延遲 appendScreenshot
                        flushSync(() => { setPdfDrawingInitialScreenshot(null); setPdfDrawingAppendScreenshot(null); });
                        setPdfDrawingBg(bgUrl ?? null);
                        setPdfDrawingKey(k => k + 1);
                        setPdfDrawingOpen(true);
                        setPdfDrawingPage(currentPage);
                        setPdfDrawingNoteId(latest.id);
                        setPdfDrawingJson(latest.drawingJson ?? undefined);
                        // 延遲設定 appendScreenshot，等元件挂載完成且 isMounted=true
                        setTimeout(() => setPdfDrawingAppendScreenshot(editedDataUrl), 100);
                      }
                      toast.success(`截圖已插入筆記第 ${existingPageCount + 1} 頁！`);
                    } else {
                      // 已滿 5 頁：彈出對話框詢問同學
                      setPageFullDialog({ open: true, screenshotUrl: editedDataUrl, existingNoteId: latest.id });
                    }
                    return;
                  }
                } catch { /* 查詢失敗，建立新筆記 */ }
              }
              // 沒有筆記（或查詢失敗）：直接開新筆記，以截圖為背景
              setPdfDrawingBg(editedDataUrl);
              setPdfDrawingKey(k => k + 1); setPdfDrawingOpen(true);
              setPdfDrawingPage(currentPage);
              setPdfDrawingNoteId(null);
              setPdfDrawingJson(undefined);
              setPdfDrawingAppendScreenshot(null);
              toast.success('截圖已載入手寫筆記！');
            } else {
              // 貼到 AI 問答
              setSplitPendingImages(prev => [...prev, editedDataUrl]);
              toast.success('截圖已貼入問答框！');
            }
          }}
          onCancel={() => setBookScreenshotSrc(null)}
        />
      )}

      {/* 貼圖筆記浮動視窗（電腦端） */}
      {pasteNoteOpen && !isTouchDevice && (
        <div
          className="fixed z-[60] bg-background border border-border rounded-2xl shadow-2xl flex flex-col"
          style={{
            top: pasteNotePos.y,
            ...(pasteNotePos.x === 0 ? { right: 16 } : { left: pasteNotePos.x }),
            width: 560,
            minHeight: 480,
            maxHeight: 'calc(100vh - 80px)'
          }}
          ref={pasteNoteRef}
        >
          {/* 標題列（可拖曳） */}
          <div
            className="flex items-center justify-between px-4 py-3 border-b border-border flex-shrink-0 cursor-grab active:cursor-grabbing select-none"
            onMouseDown={e => {
              const rect = pasteNoteRef.current?.getBoundingClientRect();
              if (!rect) return;
              pasteNoteDragRef.current = { startX: e.clientX, startY: e.clientY, origX: rect.left, origY: rect.top };
              const onMove = (me: MouseEvent) => {
                if (!pasteNoteDragRef.current) return;
                const dx = me.clientX - pasteNoteDragRef.current.startX;
                const dy = me.clientY - pasteNoteDragRef.current.startY;
                setPasteNotePos({ x: pasteNoteDragRef.current.origX + dx, y: pasteNoteDragRef.current.origY + dy });
              };
              const onUp = () => { pasteNoteDragRef.current = null; window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
              window.addEventListener('mousemove', onMove);
              window.addEventListener('mouseup', onUp);
            }}
          >
            <div className="flex items-center gap-2">
              <ClipboardPaste className="w-4 h-4 text-primary" />
              <span className="font-semibold text-sm text-foreground">貼圖筆記</span>
              <span className="text-xs text-muted-foreground">第 {currentPage} 頁</span>
              <span className="text-xs text-muted-foreground/50">（可拖曳移動）</span>
            </div>
            <button
              className="p-1 rounded-lg hover:bg-muted text-muted-foreground"
              onClick={() => { setPasteNoteOpen(false); setPasteNoteImages([]); }}
            ><X className="w-4 h-4" /></button>
          </div>
          {/* 貼圖區域 */}
          <div
            className="flex-1 overflow-y-auto p-4 flex flex-col gap-3"
            onPaste={e => {
              const items = Array.from(e.clipboardData?.items ?? []);
              const imgItem = items.find(i => i.type.startsWith('image/'));
              if (imgItem) {
                const file = imgItem.getAsFile();
                if (file) {
                  compressImage(file, 1920, 0.8).then((dataUrl) => {
                    setPasteNoteImages(prev => [...prev, dataUrl]);
                  }).catch(() => {
                    const reader = new FileReader();
                    reader.onload = ev => {
                      const dataUrl = ev.target?.result as string;
                      if (dataUrl) setPasteNoteImages(prev => [...prev, dataUrl]);
                    };
                    reader.readAsDataURL(file);
                  });
                }
              }
            }}
            tabIndex={0}
          >
            {pasteNoteImages.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-3 py-8 text-center border-2 border-dashed border-border rounded-xl">
                <ClipboardPaste className="w-10 h-10 text-muted-foreground/40" />
                <div>
                  <p className="text-sm font-medium text-foreground">請貼上截圖</p>
                  <p className="text-xs text-muted-foreground mt-1">先用截圖工具截圖，再點這裡按 Ctrl+V</p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {pasteNoteImages.map((img, i) => (
                  <div key={i} className="relative group">
                    <img
                      src={img}
                      alt={`筆記圖片 ${i + 1}`}
                      className="w-full rounded-lg border border-border object-contain"
                      style={{ imageRendering: 'pixelated' }}
                    />
                    <button
                      className="absolute top-1 right-1 w-6 h-6 bg-destructive/90 text-white rounded-full text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={() => setPasteNoteImages(prev => prev.filter((_, idx) => idx !== i))}
                    >×</button>
                  </div>
                ))}
                <div
                  className="flex items-center justify-center gap-2 py-3 border-2 border-dashed border-border rounded-xl text-xs text-muted-foreground cursor-pointer hover:border-primary/50 hover:text-primary transition-colors"
                  onPaste={e => {
                    const items = Array.from(e.clipboardData?.items ?? []);
                    const imgItem = items.find(i => i.type.startsWith('image/'));
                    if (imgItem) {
                      const file = imgItem.getAsFile();
                      if (file) {
                        compressImage(file, 1920, 0.8).then((dataUrl) => {
                          setPasteNoteImages(prev => [...prev, dataUrl]);
                        }).catch(() => {
                          const reader = new FileReader();
                          reader.onload = ev => {
                            const dataUrl = ev.target?.result as string;
                            if (dataUrl) setPasteNoteImages(prev => [...prev, dataUrl]);
                          };
                          reader.readAsDataURL(file);
                        });
                      }
                    }
                  }}
                  tabIndex={0}
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  再貼一張圖片 (Ctrl+V)
                </div>
              </div>
            )}
          </div>
          {/* 底部按鈕 */}
          <div className="px-4 py-3 border-t border-border flex gap-2 flex-shrink-0">
            <button
              className="flex-1 py-2 rounded-lg text-sm text-muted-foreground hover:bg-muted transition-colors"
              onClick={() => { setPasteNoteOpen(false); setPasteNoteImages([]); }}
            >取消</button>
            <button
              disabled={pasteNoteImages.length === 0 || pasteNoteSaving || !bookId}
              className="flex-1 py-2 rounded-lg text-sm font-medium bg-primary text-white hover:bg-primary/90 disabled:opacity-40 transition-colors"
              onClick={async () => {
                if (!bookId || pasteNoteImages.length === 0) return;
                setPasteNoteSaving(true);
                try {
                  // 將多張圖片合併為一張大圖（縱向排列）
                  let finalDataUrl: string;
                  if (pasteNoteImages.length === 1) {
                    finalDataUrl = pasteNoteImages[0];
                  } else {
                    // 將多張圖片縱向拼接
                    const imgs = await Promise.all(pasteNoteImages.map(src => new Promise<HTMLImageElement>((res, rej) => {
                      const img = new Image(); img.onload = () => res(img); img.onerror = rej; img.src = src;
                    })));
                    const totalHeight = imgs.reduce((sum, img) => sum + img.naturalHeight, 0);
                    const maxWidth = Math.max(...imgs.map(img => img.naturalWidth));
                    const canvas = document.createElement('canvas');
                    canvas.width = maxWidth; canvas.height = totalHeight;
                    const ctx2d = canvas.getContext('2d')!;
                    let y = 0;
                    for (const img of imgs) { ctx2d.drawImage(img, 0, y); y += img.naturalHeight; }
                    finalDataUrl = canvas.toDataURL('image/png');
                  }
                  await savePdfImageNoteMutation.mutateAsync({
                    bookId,
                    pageNumber: currentPage,
                    imageDataUrl: finalDataUrl,
                    source: 'book',
                    title: `第 ${currentPage} 頁 貼圖筆記`,
                  });
                  setPasteNoteOpen(false);
                  setPasteNoteImages([]);
                } catch {
                  toast.error('儲存失敗，請稍後再試');
                } finally {
                  setPasteNoteSaving(false);
                }
              }}
            >{pasteNoteSaving ? '儲存中...' : `儲存到第 ${currentPage} 頁筆記`}</button>
          </div>
        </div>
      )}
      {/* 頁數已滿對話框 */}
      {pageFullDialog?.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-background border border-border rounded-2xl shadow-2xl p-6 w-full max-w-sm mx-4">
            <div className="flex flex-col items-center text-center mb-5">
              <div className="w-14 h-14 rounded-full bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center mb-3">
                <span className="text-2xl">📝</span>
              </div>
              <h2 className="text-lg font-bold text-foreground mb-1">筆記已達 5 頁上限</h2>
              <p className="text-sm text-muted-foreground">
                現有筆記已有 5 頁，無法再插入。<br />
                舊筆記不會被刪除，可在「智能手稿」查看完整紀錄。
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <Button
                className="w-full"
                onClick={() => {
                  const { screenshotUrl } = pageFullDialog;
                  setPageFullDialog(null);
                  // 不刪除，直接開新筆記
                  setPdfDrawingBg(screenshotUrl);
                  setPdfDrawingKey(k => k + 1); setPdfDrawingOpen(true);
                  setPdfDrawingPage(currentPage);
                  setPdfDrawingNoteId(null);
                  setPdfDrawingJson(undefined);
                  setPdfDrawingAppendScreenshot(null);
                  toast.success('已開新筆記');
                }}
              >
                ➕ 直接開新筆記
              </Button>
              <Button
                variant="ghost"
                className="w-full text-muted-foreground"
                onClick={() => setPageFullDialog(null)}
              >
                取消
              </Button>
            </div>
          </div>
        </div>
      )}
      {/* 存到手稿：覆蓋/另存對話框 */}
      {saveToManuscriptDialog?.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-background border border-border rounded-2xl shadow-2xl p-6 w-full max-w-md mx-4">
            <div className="flex flex-col items-center text-center mb-4">
              <div className="w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center mb-3">
                <span className="text-2xl">📋</span>
              </div>
              <h2 className="text-lg font-bold text-foreground mb-1">存到智能手稿</h2>
              <p className="text-sm text-muted-foreground">將目前 PDF 頁面（含筆跡）截圖存入智能手稿</p>
            </div>
            {/* 預覽圖 */}
            <div className="mb-4 rounded-lg overflow-hidden border border-border">
              <img src={saveToManuscriptDialog.dataUrl} alt="預覽" className="w-full max-h-48 object-contain bg-white" />
            </div>
            <div className="flex flex-col gap-2">
              {/* 如有同頁已存手稿，顯示覆蓋選項 */}
              {saveToManuscriptDialog.existingNotes.map(note => (
                <Button
                  key={note.id}
                  variant="outline"
                  className="w-full text-sm"
                  disabled={saveToManuscriptLoading}
                  onClick={async () => {
                    setSaveToManuscriptLoading(true);
                    try {
                      await savePdfImageNoteMutation.mutateAsync({
                        id: note.id,
                        bookId: parseInt(bookId ?? '0'),
                        pageNumber: currentPage,
                        title: note.title,
                        imageDataUrl: saveToManuscriptDialog.dataUrl,
                        source: 'book',
                      });
                      setSaveToManuscriptDialog(null);
                    } catch { toast.error('儲存失敗'); }
                    finally { setSaveToManuscriptLoading(false); }
                  }}
                >
                  🔄 覆蓋「{note.title}」
                </Button>
              ))}
              {/* 另存新手稿 */}
              <Button
                className="w-full"
                disabled={saveToManuscriptLoading}
                onClick={async () => {
                  setSaveToManuscriptLoading(true);
                  try {
                    await savePdfImageNoteMutation.mutateAsync({
                      bookId: parseInt(bookId ?? '0'),
                      pageNumber: currentPage,
                      title: `第 ${currentPage} 頁 筆記`,
                      imageDataUrl: saveToManuscriptDialog.dataUrl,
                      source: 'book',
                    });
                    setSaveToManuscriptDialog(null);
                  } catch { toast.error('儲存失敗'); }
                  finally { setSaveToManuscriptLoading(false); }
                }}
              >
                ➕ 另存新手稿
              </Button>
              <Button variant="ghost" className="w-full text-muted-foreground" onClick={() => setSaveToManuscriptDialog(null)}>
                取消
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
// ─── 點數顯示元件 ─────────────────────────────────────────────────────────────────────────────────
function CreditsDisplay() {
  const { user } = useAuth();
  const creditsQuery = trpc.credits.getBalance.useQuery(undefined, {
    enabled: !!user,
    staleTime: 30_000,
  });
  const balance = creditsQuery.data?.balance ?? 0;
  return (
    <div className="flex items-center gap-1.5 flex-shrink-0 bg-primary/10 text-primary rounded-full px-3 py-1">
      <Zap className="w-3.5 h-3.5" />
      <span className="text-sm font-semibold">{balance}</span>
    </div>
  );
}

// ─── 主元件 ─────────────────────────────────────────────────────────────────────────────────
export default function TutorChat() {
  const { bookId } = useParams<{ bookId: string }>();
  const [, navigate] = useLocation();
  const { user, loading: authLoading } = useAuth();
  const isTouchDevice = useIsTouchDevice(); // 偵測觸控裝置（iPad/平板）
  const { openNotepad, isOpen: isNotepadOpen, payload: notepadPayload } = useFloatingNotepad();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sessionId, setSessionId] = useState<number | undefined>();
  const [isAsking, setIsAsking] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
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
  // Tab
  const [activeTab, setActiveTab] = useState<"chat" | "practice" | "solve" | "chapters" | "lessonpoints" | "classroom" | "notes" | "lecture" | "calendar" | "drawing_notes">("chat");
  const activeTabRef = useRef(activeTab);
  // 從 ChaptersTab 切換到 solve tab 時，傳遞的 sessionId 和 solveBookId
  const [solveTabSessionId, setSolveTabSessionId] = useState<number | null>(null);
  const [solveTabSolveBookId, setSolveTabSolveBookId] = useState<number | null>(null);
  const [solveTabKey, setSolveTabKey] = useState(0); // 每次切換到 solve tab 時遞增，強制重新掛載 SmartSolveTab
  const [solveTabQuestionId, setSolveTabQuestionId] = useState<number | null>(null);
  useEffect(() => { activeTabRef.current = activeTab; }, [activeTab]);
  // 函授跳轉（從智能筆記點擊時間點，切換到智能影音分頁並定位）
  const [lectureJumpTo, setLectureJumpTo] = useState<{ unitId: number; timeSec: number } | null>(null);
  // 題庫跳轉（從「這頁有考題嗎？」按鈕觸發）
  const [jumpToSessionId, setJumpToSessionId] = useState<number | null>(null);
  const [jumpToSolveBookId, setJumpToSolveBookId] = useState<number | null>(null);
  // 智能書本跳頁（從手寫筆記點擊「書本」按鈕時使用）
  const [chaptersJumpPage, setChaptersJumpPage] = useState<number | null>(null);
  // 函授手寫筆記畫板開關
  const [lectureDrawingOpen, setLectureDrawingOpen] = useState(false);
  // 函授手寫筆記 PDF 截圖背景
  const [lectureDrawingBgImage, setLectureDrawingBgImage] = useState<string | undefined>(undefined);
  // 函授手寫筆記對應的 PDF 頁碼（0 = 未指定）
  const [lectureDrawingPdfPage, setLectureDrawingPdfPage] = useState<number>(0);
  // 函授手寫筆記儲存 mutation
  const lectureDrawingSaveMutation = trpc.pdfImageNotes.save.useMutation({
    onSuccess: () => {
      toast.success('\u624b\u5beb\u7b46\u8a18\u5df2\u5132\u5b58');
      utils.pdfImageNotes.listByBook.invalidate();
      utils.pdfImageNotes.listAll.invalidate();
    },
    onError: (e) => { toast.error('\u5132\u5b58\u5931\u6557\uff1a' + e.message); },
  });
  // 字體大小（14~22px，預設16，從 localStorage 讀取）
  const [chatFontSize, setChatFontSize] = useState<number>(() => {
    const saved = localStorage.getItem("tutorChatFontSize");
    return saved ? Math.min(18, Math.max(14, parseInt(saved))) : 16;
  });
  const handleFontSizeChange = (delta: number) => {
    setChatFontSize(prev => {
      const next = Math.min(18, Math.max(14, prev + delta));
      localStorage.setItem("tutorChatFontSize", String(next));
      return next;
    });
  };
  // 章節限制提問
  const [selectedChapterId, setSelectedChapterId] = useState<number | undefined>(undefined);
  const [selectedChapterTitle, setSelectedChapterTitle] = useState<string | undefined>(undefined);
  // 簡答 / 詳解模式切換
  const [answerMode, setAnswerMode] = useState<"brief" | "detail">("brief");
  // 章節瀏覽分割畫面的 AI 對話紀錄（提升到父層，切換 Tab 不清空）
  const [chapterChatMessages, setChapterChatMessages] = useState<Message[]>([]);
  const [chapterSessionId, setChapterSessionId] = useState<number | undefined>();

  const bookIdNum = parseInt(bookId ?? "0");
  const chatUrlParams = new URLSearchParams(window.location.search);
  const multiBookIds = useMemo(() => {
    const ids = (chatUrlParams.get("multiIds") ?? "")
      .split(",")
      .map((id) => parseInt(id.trim()))
      .filter((id) => Number.isFinite(id) && id > 0);
    return Array.from(new Set([bookIdNum, ...ids].filter((id) => id > 0)));
  }, [bookIdNum, window.location.search]);
  const [selectedTutorBookId, setSelectedTutorBookId] = useState<number>(bookIdNum);
  const [scopePageInput, setScopePageInput] = useState("");
  const activeTutorBookId = selectedTutorBookId || bookIdNum;
  const scopedPage = scopePageInput.trim() ? parseInt(scopePageInput.trim()) : undefined;

  useEffect(() => {
    if (bookIdNum && !selectedTutorBookId) setSelectedTutorBookId(bookIdNum);
  }, [bookIdNum, selectedTutorBookId]);

  // TutorChat Tab 開關
  const { data: tutorTabToggles } = trpc.featureToggles.getTutorTabToggles.useQuery(
    { bookId: activeTutorBookId || undefined },
    { enabled: !!activeTutorBookId, staleTime: 0, refetchOnMount: 'always' }
  );
  const isTabVisible = (key: string): boolean => tutorTabToggles?.toggles?.[key] ?? true;
  // 當開關載入後，若目前 activeTab 已被隱藏，自動切換到第一個可見的 Tab
  const ALL_TAB_KEYS = ["chat","classroom","lessonpoints","chapters","lecture","practice","solve","notes","drawing_notes","calendar"] as const;
  useEffect(() => {
    if (!tutorTabToggles) return;
    if (!isTabVisible(activeTab)) {
      const firstVisible = ALL_TAB_KEYS.find(k => tutorTabToggles?.toggles?.[k] ?? true);
      if (firstVisible) setActiveTab(firstVisible);
    }
  }, [tutorTabToggles]);


  // 從 URL 讀取類科名稱、老師名稱和類科 ID
  const urlParams = new URLSearchParams(window.location.search);
  const subjectName = urlParams.get("subjectName") ?? "";
  const teacherLabel = urlParams.get("label") ?? "";
  const subjectIdFromUrl = urlParams.get("subjectId") ? parseInt(urlParams.get("subjectId")!) : undefined;
  // 顯示標題：「類科 · 老師」或退回書本標題
  const displayTitle = subjectName
    ? (teacherLabel ? `${subjectName} · ${teacherLabel}` : subjectName)
    : null;

  const { data: book, isLoading: bookLoading } = trpc.tutorPublic.getBookDetail.useQuery(
    { bookId: activeTutorBookId },
    { enabled: !!activeTutorBookId && !!user, retry: false }
  );
  const { data: teacherBooks = [] } = trpc.tutorPublic.getBooksByIds.useQuery(
    { bookIds: multiBookIds },
    { enabled: !!user && multiBookIds.length > 1, retry: false }
  );
  const availableTutorBooks = teacherBooks.length > 0 ? teacherBooks : (book ? [book] : []);
  const { data: scopeChapters = [] } = trpc.tutorChat.getChapters.useQuery(
    { bookId: activeTutorBookId },
    { enabled: !!user && !!activeTutorBookId && activeTab === "chat", retry: false }
  );

  const utils = trpc.useUtils();

  const askMutation = trpc.tutorChat.ask.useMutation({
    onSuccess: (data) => {
      setSessionId(data.sessionId);
      setMessages((prev) => [...prev, {
        role: "assistant",
        content: data.answer,
        sources: data.sources,
        createdAt: Date.now(),
        followUpQuestions: (data as any).followUpQuestions ?? [],
      }]);
      setIsAsking(false);
      utils.tutorChat.getSessions.invalidate();
    },
    onError: (error) => {
      toast.error("提問失敗：" + error.message);
      setIsAsking(false);
    },
  });

  // Streaming 提問：SSE 收集完整回答後一次呼現示（不邊生成邊跳動）
  const handleStreamAsk = async (q: string, images: string[], mode: "brief" | "detail" = "detail") => {
    const history = messages.filter((m) => m.content !== "__loading__").slice(-6).map((m) => ({ role: m.role, content: m.content }));
    const pageScope = scopedPage && Number.isFinite(scopedPage) && scopedPage > 0 ? scopedPage : undefined;
    const activeBookTitle = availableTutorBooks.find((b: any) => b.id === activeTutorBookId)?.title ?? book?.title;
    const scopePrompt = [
      activeBookTitle ? `請優先根據《${activeBookTitle}》回答。` : "",
      selectedChapterTitle ? `回答範圍限制在「${selectedChapterTitle}」。` : "",
      pageScope ? `回答範圍限制在第 ${pageScope} 頁附近。` : "",
    ].filter(Boolean).join("\n");
    const scopedQuestion = scopePrompt ? `${scopePrompt}\n\n學生問題：${q}` : q;

    try {
      const resp = await fetch("/api/stream/tutor-chat", {
        method: "POST",
        credentials: "include", // Ensure cookies are sent in production
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookId: activeTutorBookId,
          question: scopedQuestion,
          sessionId,
          subjectId: subjectIdFromUrl,
          imageUrls: images.length > 0 ? images : undefined,
          history,
          chapterId: selectedChapterId,
          currentPage: pageScope,
          isFollowUp: false,
          answerMode: mode,
        }),
      });

      if (!resp.ok || !resp.body) {
        throw new Error("伺服器錯誤");
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let fullText = "";
      let streamSources: any[] = [];
      let newSessionId: number | undefined;

      // 收集完整回答，不即時更新畫面
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const parsed = JSON.parse(line.slice(6));
            if (parsed.error) {
              toast.error("提問失敗：" + parsed.error);
              setIsAsking(false);
              return;
            }
            if (parsed.type === "session") {
              newSessionId = parsed.sessionId;
              setSessionId(parsed.sessionId);
            } else if (parsed.type === "sources") {
              streamSources = parsed.sources;
            } else if (parsed.type === "chunk") {
              fullText += parsed.text;
            } else if (parsed.type === "done") {
              // 全部收完後一次呼現示
              // 若是 detail 模式的回答，標記 isDetailDone=true 讓「詳細解析」按鈕不再出現
              setMessages((prev) => [...prev, {
                role: "assistant",
                content: fullText,
                sources: streamSources,
                createdAt: Date.now(),
                isStreaming: false,
                followUpQuestions: parsed.followUpQuestions ?? [],
                isDetailDone: mode === "detail",
              }]);
              utils.tutorChat.getSessions.invalidate();
            }
          } catch { /* 解析失敗跳過 */ }
        }
      }
    } catch (err: any) {
      toast.error("提問失敗：" + (err?.message || "未知錯誤"));
    } finally {
      setIsAsking(false);
    }
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // 貼上圖片（Ctrl+V）
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      // 只有在「智能問答」 Tab（chat）才觸發截圖編輯器
      if (activeTabRef.current !== "chat") return;
      // 如果貼上目標是筆記 Textarea（data-note-paste 屬性），跳過全域處理
      const target = e.target as HTMLElement;
      if (target && (target.getAttribute('data-note-paste') === 'true' || target.closest('[data-note-paste="true"]'))) return;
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

  const readFileAsBase64 = async (file: File, cb: (base64: string) => void) => {
    try {
      const dataUrl = await compressImage(file, 1920, 0.8);
      cb(dataUrl);
    } catch {
      const reader = new FileReader();
      reader.onload = (e) => {
        if (e.target?.result) {
          let dataUrl = e.target.result as string;
          if (dataUrl.startsWith('data:') && !dataUrl.startsWith('data:image/')) {
            dataUrl = dataUrl.replace(/^data:[^;]*;base64,/, 'data:image/png;base64,');
          }
          cb(dataUrl);
        }
      };
      reader.readAsDataURL(file);
    }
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
    const imgs = [...pendingImages];
    setMessages((prev) => [...prev, { role: "user", content: displayContent, imageUrls: imgs.length > 0 ? imgs : undefined, createdAt: Date.now() }]);
    setInput("");
    setPendingImages([]);
    setIsAsking(true);
    handleStreamAsk(displayContent, imgs, answerMode);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  const handleSelectSession = async (sid: number) => {
    setSessionId(sid);
    setMessages([]);
    setActiveTab("chat");
    setLoadingHistory(true);
    try {
      const history = await utils.tutorChat.getHistory.fetch({ sessionId: sid });
      if (history && history.length > 0) {
        const converted: Message[] = history.map((m: any) => ({
          role: m.role as "user" | "assistant",
          content: m.content,
          sources: m.sources ? (() => { try { return JSON.parse(m.sources); } catch { return []; } })() : [],
          createdAt: typeof m.createdAt === 'number' ? m.createdAt : new Date(m.createdAt).getTime(),
        }));
        setMessages(converted);
      } else {
        toast.info("此對話尚無訊息記錄，繼續提問即可延續");
      }
    } catch {
      toast.error("載入對話失敗，請重試");
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleNewChat = () => {
    setSessionId(undefined);
    setMessages([]);
    setPendingImages([]);
    setInput("");
    setSelectedChapterId(undefined);
    setSelectedChapterTitle(undefined);
  };

  const handleAskAboutChapter = (chapterId: number, chapterTitle: string) => {
    setSelectedChapterId(chapterId);
    setSelectedChapterTitle(chapterTitle);
    setScopePageInput("");
    setActiveTab("chat");
    setInput("");
    toast.info(`切換為「${chapterTitle}」章節提問模式`);
  };

  // 推薦問題：從 QA 動態生成
  const handleTutorBookChange = (nextBookId: number) => {
    if (!nextBookId || nextBookId === activeTutorBookId) return;
    setSelectedTutorBookId(nextBookId);
    setSelectedChapterId(undefined);
    setSelectedChapterTitle(undefined);
    setScopePageInput("");
    setSessionId(undefined);
    setMessages([]);
  };

  const handleScopeChapterChange = (chapterIdValue: string) => {
    const chapterId = parseInt(chapterIdValue);
    if (!chapterIdValue || !Number.isFinite(chapterId)) {
      setSelectedChapterId(undefined);
      setSelectedChapterTitle(undefined);
      return;
    }
    const chapter = scopeChapters.find((ch: any) => ch.id === chapterId);
    setSelectedChapterId(chapterId);
    setSelectedChapterTitle(chapter?.title ?? undefined);
    setScopePageInput("");
  };

  const setScopedPrompt = (prompt: string) => {
    setInput(prompt);
    setTimeout(() => textareaRef.current?.focus(), 50);
  };

  const openGoogleAiMode = () => {
    const query = input.trim();
    if (!query) return;
    const url = `https://www.google.com/search?udm=50&q=${encodeURIComponent(query)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const sessionKey = typeof window !== 'undefined' ? `shown_q_${activeTutorBookId}` : '';
  const getShownQuestions = React.useCallback(() => { try { return JSON.parse(sessionStorage.getItem(sessionKey) ?? '[]'); } catch { return []; } }, [sessionKey]);
  const addShownQuestions = React.useCallback((qs: string[]) => { try { sessionStorage.setItem(sessionKey, JSON.stringify([...getShownQuestions(), ...qs].slice(-20))); } catch {} }, [sessionKey, getShownQuestions]);
  // useMemo 穩定陣列參考，避免每次 render 產生新陣列導致 tRPC query 重新 fetch
  const excludeQuestions = React.useMemo(() => getShownQuestions(), [activeTutorBookId]); // eslint-disable-line react-hooks/exhaustive-deps

  const {
    data: dynamicSuggestions,
    isLoading: suggestionsLoading,
    refetch: refetchSuggestions,
  } = trpc.tutorPublic.getDynamicSuggestions.useQuery(
    { bookIds: activeTutorBookId ? [activeTutorBookId] : [], excludeQuestions },
    {
      enabled: !!activeTutorBookId && !authLoading && !!user,
      staleTime: 0,
      gcTime: 0,
      refetchOnMount: true,
      retry: 1,
    }
  );

  // 記錄已顯示的推薦問題
  React.useEffect(() => {
    if (dynamicSuggestions && dynamicSuggestions.length > 0) {
      addShownQuestions(dynamicSuggestions.map((s: any) => s.question ?? s));
    }
  }, [dynamicSuggestions]);

  // null = 載入中顯示 skeleton
  const quickSuggestions = (authLoading || suggestionsLoading) ? null : (dynamicSuggestions ?? []);

  // 若有 displayTitle（從 URL 來的類科+老師名稱），不需等待書本載入
  if (bookLoading && !displayTitle) {
    return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;
  }

  return (
    <div className="flex flex-col bg-background overflow-hidden" style={{ height: '100dvh' }}>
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

      {/* 函授手寫筆記畫板覆蓋層 */}
      {lectureDrawingOpen && (
        <div className="fixed inset-0 z-50 bg-background flex flex-col">
          <DrawingCanvas
            noteMode={true}
            saveLabel="儲存筆記"
            backgroundImage={lectureDrawingBgImage}
            onSave={(imageDataUrl, pagesJson) => {
              if (!bookIdNum) return;
              lectureDrawingSaveMutation.mutate({
                bookId: bookIdNum,
                pageNumber: lectureDrawingPdfPage,  // 自動對應 PDF 頁碼
                source: "lecture",
                imageDataUrl,
                drawingJson: pagesJson,
              });
            }}
            onCancel={() => { setLectureDrawingOpen(false); setLectureDrawingBgImage(undefined); setLectureDrawingPdfPage(0); }}
          />
        </div>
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
          <Button variant="ghost" className="flex-shrink-0 text-sm gap-1.5 px-2.5" onClick={() => setSidebarOpen(true)} title="對話歷史">
            <PanelLeftOpen className="w-4 h-4" />
            <span>歷史對話</span>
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
            <h1 className="font-semibold text-sm truncate">{displayTitle ?? book?.title ?? "AI 助教"}</h1>
            {!displayTitle && book?.author && <p className="text-xs text-muted-foreground truncate">{book.author}</p>}
          </div>
          {book?.examType && <Badge variant="secondary" className="flex-shrink-0 text-xs">{book.examType}</Badge>}
          {/* 點數顯示 */}
          <CreditsDisplay />
        </div>
      </div>

      {/* Tab 切換列 - 一行滿版可滞動 */}
      <div className="sticky top-14 z-10 bg-background/95 backdrop-blur border-b border-border">
        <div className="relative">
          {/* 左漸層提示 */}
          <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-8 z-10 bg-gradient-to-r from-background/95 to-transparent flex items-center justify-start pl-1">
            <ChevronLeft className="w-4 h-4 text-muted-foreground/60" />
          </div>
          {/* 右漸層提示 */}
          <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 z-10 bg-gradient-to-l from-background/95 to-transparent flex items-center justify-end pr-1">
            <ChevronRight className="w-4 h-4 text-muted-foreground/60" />
          </div>
          <div className="flex justify-center overflow-x-auto" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
            {([
              { key: "chat", label: "智能問答", icon: MessageSquare },
              { key: "classroom", label: "智能課堂", icon: ClipboardList },
              { key: "lessonpoints", label: "智能知識", icon: BookOpen },
              { key: "chapters", label: "智能書本", icon: BookMarked },
              { key: "lecture", label: "智能影音", icon: GraduationCap },
              { key: "practice", label: "智能練題", icon: ListChecks },
              { key: "solve", label: "智能題庫", icon: Brain },
              { key: "notes", label: "智能筆記", icon: Bookmark },
              { key: "drawing_notes", label: "智能手稿", icon: PenLine },
              { key: "calendar", label: "智能考情", icon: Calendar },
            ] as const).filter(({ key }) => isTabVisible(key)).map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                onClick={() => setActiveTab(key)}
                className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === key
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 訊息區域 */}
      <div className="flex-1 overflow-y-auto min-h-0" style={{ display: activeTab === "chat" ? "block" : "none", fontSize: `${chatFontSize}px` }}>
        <div className="max-w-4xl mx-auto px-4 py-6 w-full flex flex-col gap-6">
          {loadingHistory ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              <p className="text-sm text-muted-foreground">載入對話記錄中...</p>
            </div>
          ) : messages.length === 0 ? (
            <div className="text-center pt-4 pb-2">
              <div className="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-3">
                <Bot className="w-6 h-6 text-primary" />
              </div>
              <h2 className="text-lg font-bold text-foreground mb-1">{displayTitle ?? book?.title ?? "AI 助教"}</h2>
              {book?.author && (
                <p className="text-sm font-medium text-primary mb-1">✍️ 作者：{book.author} 老師</p>
              )}
              <p className="text-muted-foreground mb-4 max-w-md mx-auto text-sm">
                精準搜尋書本講義回答問題
              </p>
              {/* 推薦問題區 */}
              <div className="max-w-lg mx-auto">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-muted-foreground">建議問題</span>
                {quickSuggestions !== null && quickSuggestions.length > 0 && (
                  <button
                    onClick={() => {
                      addShownQuestions(quickSuggestions.map((s: any) => s.question ?? s));
                      refetchSuggestions();
                    }}
                    disabled={suggestionsLoading}
                    className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 transition-colors disabled:opacity-50"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" className={`w-3.5 h-3.5 ${suggestionsLoading ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                    換一批
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(quickSuggestions === null || suggestionsLoading) ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-16 rounded-xl bg-gradient-to-r from-muted via-muted/60 to-muted animate-pulse"
                      style={{ animationDelay: `${i * 120}ms` }}
                    >
                      <div className="h-2.5 bg-muted-foreground/10 rounded-full m-4 w-3/4" />
                      <div className="h-2 bg-muted-foreground/10 rounded-full mx-4 w-1/2" />
                    </div>
                  ))
                ) : quickSuggestions.length > 0 ? (
                  quickSuggestions.map((s: any, i: number) => (
                    <button
                      key={i}
                      className="text-left px-4 py-3 rounded-xl border border-border hover:border-primary/50 hover:bg-primary/5 transition-all text-sm text-muted-foreground hover:text-foreground"
                      style={{ animation: `fadeIn 0.3s ease ${i * 80}ms both` }}
                      onClick={() => {
                        const q = typeof s === 'string' ? s : (s.question ?? s);
                        if (isAsking) return;
                        setMessages((prev) => [...prev, { role: 'user', content: q, createdAt: Date.now() }]);
                        setInput('');
                        setIsAsking(true);
                        setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
                        handleStreamAsk(q, [], answerMode);
                      }}
                    >
                      {typeof s === 'string' ? s : (s.question ?? s)}
                    </button>
                  ))
                ) : (
                  <div className="col-span-2 text-sm text-muted-foreground text-center py-4">
                    直接輸入問題開始學習
                  </div>
                )}
              </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-6 w-full">
            {messages.map((msg, i) => (
              <MessageBubble
                key={i}
                message={msg}
                bookId={bookIdNum || undefined}
                question={msg.role === "assistant" && i > 0 ? messages[i - 1]?.content : undefined}
                subjectName={subjectName || undefined}
                onDetailAsk={(q) => {
                  if (isAsking) return;
                  setMessages((prev) => [...prev, { role: "user", content: q, createdAt: Date.now() }]);
                  setInput("");
                  setIsAsking(true);
                  setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
                  handleStreamAsk(q, [], "detail");
                }}
                onMarkDetailDone={() => {
                  setMessages((prev) => prev.map((m, idx) => idx === i ? { ...m, isDetailDone: true } : m));
                }}
                onFollowUp={(q) => {
                  if (isAsking) return;
                  setMessages((prev) => [...prev, { role: 'user', content: q, createdAt: Date.now() }]);
                  setInput('');
                  setIsAsking(true);
                  setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
                  handleStreamAsk(q, [], answerMode);
                }}
              />
            ))}
            </div>
          )
          }

          {isAsking && (
            <div className="flex gap-3">
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-muted border border-border flex items-center justify-center">
                <Bot className="w-4 h-4 text-primary" />
              </div>
              <div className="bg-card border border-border rounded-2xl rounded-tl-sm px-4 py-3">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <span className="text-base" style={{ animation: 'thinkingBounce 1.2s ease-in-out infinite', display: 'inline-block' }}>📖</span>
                  <span className="flex gap-1 items-center">
                    <span>正在搜尋講義內容</span>
                    <span className="flex gap-0.5">
                      {[0, 1, 2].map(i => (
                        <span key={i} className="w-1 h-1 rounded-full bg-primary/60 inline-block" style={{ animation: `thinkingBounce 1.2s ease-in-out ${i * 0.2}s infinite` }} />
                      ))}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* 練習題 Tab */}
            {activeTab === "practice" && (
        <div className="flex-1 overflow-y-auto min-h-0">
          <PracticeTab bookId={bookIdNum} subjectName={subjectName || undefined} bookTitle={book?.title || undefined} isTabVisible={isTabVisible} />
        </div>
      )}
      {/* 智能題庫 Tab */}
      {activeTab === "solve" && (
        <div className="flex-1 overflow-hidden min-h-0 flex flex-col">
          <SmartSolveTab
            key={solveTabKey}
            smartBookId={bookIdNum}
            bookId={bookIdNum}
            subjectName={subjectName || undefined}
            onAskAI={(q) => { setInput(q); setActiveTab('chat'); setTimeout(() => textareaRef.current?.focus(), 100); }}
            initialSessionId={solveTabSessionId}
            initialSolveBookId={solveTabSolveBookId}
            initialQuestionId={solveTabQuestionId}
            onSwitchToChapters={(page) => { setChaptersJumpPage(page); setActiveTab('chapters'); }}
          />
        </div>
      )}
      {/* 知識點 Tab */}
      {activeTab === "lessonpoints" && (
        <div className="flex-1 overflow-y-auto min-h-0">
          <LessonPointsTab bookId={bookIdNum} subjectName={subjectName || undefined} onAskAI={(q) => { setInput(q); setActiveTab('chat'); setTimeout(() => textareaRef.current?.focus(), 100); }} />
        </div>
      )}

      {/* 章節瀏覽 Tab（用 display:none 隱藏而非條件渲染，保持 state 不被清空） */}
      <div className="flex-1 overflow-hidden min-h-0 flex flex-col" style={{ display: activeTab === 'chapters' ? 'flex' : 'none' }}>
        <ChaptersTab bookId={bookIdNum} pdfUrl={book?.pdfUrl} onAskAboutChapter={handleAskAboutChapter} fontSize={chatFontSize} externalMessages={chapterChatMessages} onMessagesChange={setChapterChatMessages} externalSessionId={chapterSessionId} onSessionIdChange={setChapterSessionId} subjectId={subjectIdFromUrl} externalJumpPage={chaptersJumpPage ?? undefined} onJumpConsumed={() => setChaptersJumpPage(null)} onSwitchToSolveTab={(sessionId, solveBookId, questionId) => { setSolveTabSessionId(sessionId); setSolveTabSolveBookId(solveBookId); setSolveTabQuestionId(questionId ?? null); setSolveTabKey(k => k + 1); setActiveTab('solve'); }} />
      </div>

      {/* AI 課堂 Tab */}
      {activeTab === "classroom" && (
        <div className="flex-1 overflow-y-auto min-h-0">
          <AIClassroomTab bookId={bookIdNum} subjectId={subjectIdFromUrl} />
        </div>
      )}

      {/* 智能影音 Tab（用 display:none 隱藏而非條件渲染，保持 state 不被清空） */}
      <div className="flex-1 overflow-hidden min-h-0" style={{ display: activeTab === 'lecture' ? 'flex' : 'none', flexDirection: 'column' }}>
        <LectureCourseTab subjectId={subjectIdFromUrl} bookId={bookIdNum || undefined} jumpTo={lectureJumpTo} onJumpConsumed={() => setLectureJumpTo(null)}         onOpenHandwriting={(bgImage, pdfPage) => { setLectureDrawingBgImage(bgImage); setLectureDrawingPdfPage(pdfPage ?? 0); setLectureDrawingOpen(true); }} />
      </div>

      {/* 智能考情 Tab */}
      {activeTab === "calendar" && (
        <div className="flex-1 overflow-hidden min-h-0">
          <CalendarTab bookId={bookIdNum} subjectId={subjectIdFromUrl} subjectName={subjectName || undefined} />
        </div>
      )}

      {/* 智能筆記 Tab */}
      {activeTab === "notes" && (
        <div className="flex-1 overflow-hidden min-h-0">
          <InlineNotesTab
            bookId={bookIdNum}
            subjectId={subjectIdFromUrl}
            subjectName={subjectName || undefined}
            onSwitchToLecture={(unitId, timeSec) => { setLectureJumpTo({ unitId, timeSec }); setActiveTab('lecture'); }}
            onGoToBook={(pg) => { setChaptersJumpPage(pg); setActiveTab('chapters'); }}
            onGoToLecture={(_pg) => { setActiveTab('lecture'); }}
            isTabVisible={isTabVisible}
          />
        </div>
      )}

      {/* 手寫筆記 Tab */}
      {activeTab === "drawing_notes" && (
        <div className="flex-1 overflow-hidden min-h-0">
          <DrawingNotesTab bookId={bookIdNum} onGoToPage={(pg) => { setChaptersJumpPage(pg); setActiveTab('chapters'); }} onSwitchToLecture={(unitId, timeSec) => { setLectureJumpTo({ unitId, timeSec }); setActiveTab('lecture'); }} />
        </div>
      )}

      {/* 輸入區域（僅 chat tab 顯示） */}
      <div className="sticky bottom-0 bg-background/95 backdrop-blur border-t border-border" style={{ display: activeTab === "chat" ? "block" : "none" }}>
        <div className="max-w-4xl mx-auto px-4 pt-3 pb-2 space-y-2">
          {/* 章節限制提示 */}
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-2">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <BookOpen className="w-4 h-4 text-primary" />
              <span>{teacherLabel || "助教"}先幫你鎖定回答範圍</span>
            </div>
            {availableTutorBooks.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {availableTutorBooks.map((b: any) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => handleTutorBookChange(Number(b.id))}
                    className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${
                      Number(b.id) === activeTutorBookId
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-background text-muted-foreground border-border hover:border-primary/50 hover:text-foreground"
                    }`}
                    title={b.title ?? ""}
                  >
                    <span className="inline-block max-w-[180px] truncate align-bottom">{b.title}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_120px_auto] gap-2">
              <select
                className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                value={selectedChapterId ?? ""}
                onChange={(e) => handleScopeChapterChange(e.target.value)}
              >
                <option value="">整本書</option>
                {scopeChapters.map((chapter: any) => (
                  <option key={chapter.id} value={chapter.id}>
                    {chapter.title}
                  </option>
                ))}
              </select>
              <Input
                value={scopePageInput}
                onChange={(e) => {
                  setScopePageInput(e.target.value.replace(/[^\d]/g, ""));
                  if (e.target.value.trim()) {
                    setSelectedChapterId(undefined);
                    setSelectedChapterTitle(undefined);
                  }
                }}
                placeholder="頁碼"
                className="h-9"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9"
                onClick={() => {
                  setSelectedChapterId(undefined);
                  setSelectedChapterTitle(undefined);
                  setScopePageInput("");
                }}
              >
                清除範圍
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {["整理這個範圍的重點", "用例題解釋", "列出常考陷阱", "只出 1 題檢測我，先不要給答案"].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => setScopedPrompt(prompt)}
                  className="px-3 py-1.5 rounded-full bg-background border border-border text-xs text-muted-foreground hover:text-foreground hover:border-primary/50 transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
          {selectedChapterTitle && (
            <div className="flex items-center gap-2 px-3 py-1.5 bg-primary/10 rounded-lg text-xs">
              <BookMarked className="w-3.5 h-3.5 text-primary flex-shrink-0" />
              <span className="text-primary font-medium flex-1 truncate">限制範圍：{selectedChapterTitle}</span>
              <button
                className="text-muted-foreground hover:text-foreground ml-auto"
                onClick={() => { setSelectedChapterId(undefined); setSelectedChapterTitle(undefined); }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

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

          {/* 簡答 / 詳解切換 */}
          <div className="flex items-center gap-1 mb-1">
            <span className="text-xs text-muted-foreground mr-1">回答模式：</span>
            <button
              onClick={() => setAnswerMode("brief")}
              className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                answerMode === "brief"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              ⚡ 簡答（快）
            </button>
            <button
              onClick={() => setAnswerMode("detail")}
              className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                answerMode === "detail"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              📚 詳解（完整）
            </button>
          </div>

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
              variant="outline"
              size="icon"
              className="flex-shrink-0 h-11 w-11 rounded-xl"
              disabled={!input.trim() || isAsking}
              onClick={openGoogleAiMode}
              title="用 Google AI 模式搜尋"
            >
              <Sparkles className="w-4 h-4" />
            </Button>
            <Button
              size="icon" className="flex-shrink-0 h-11 w-11 rounded-xl"
              disabled={(!input.trim() && pendingImages.length === 0) || isAsking}
              onClick={handleSend}
            >
              {isAsking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </Button>
          </div>
          <div className="flex items-center justify-between mt-1">
            <p className="text-xs text-muted-foreground">AI 回答基於書本講義內容，僅供學習參考</p>
            {(messages.length > 0 || sessionId) && (
              <button
                onClick={handleNewChat}
                disabled={isAsking}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive transition-colors disabled:opacity-40"
                title="清除對話，開始新的提問"
              >
                <Eraser className="w-3 h-3" />
                清除對話
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ==================== AI 智能課堂 ====================
type ClassroomPhase = "select" | "loading" | "teaching" | "quiz" | "feedback" | "summary" | "noData";

interface QuizData {
  question: string;
  options: { label: string; text: string; explanation?: string }[];
  correctAnswer: string;
}

interface KnowledgePointData {
  title: string;
  content: string;
}

type ConversationItem = {
  role: "teacher" | "student";
  content: string;
  isCorrect?: boolean | null;
  kp?: KnowledgePointData; // 知識點資料（用於儲存到智能筆記）
  quiz?: QuizData; // 已答題的選擇題（用於收合顯示）
  selectedAnswer?: string; // 學生選擇的答案
  isCollapsed?: boolean; // 歷史知識點預設收合
  isQA?: boolean; // 問老師的回答（不屬於知識點，不觸發考題卡片）
};

// =====================================================
// LectureCourseTab：智能影音（內嵌版，使用影音課程）
// =====================================================
function LectureCourseTab({ subjectId, bookId, jumpTo, onJumpConsumed, onOpenHandwriting }: { subjectId?: number; bookId?: number; jumpTo?: { unitId: number; timeSec: number } | null; onJumpConsumed?: () => void; onOpenHandwriting?: (bgImage?: string, pdfPage?: number) => void }) {
  // 將 jumpTo 傳給 VideoCourseEmbedded，跳轉完成後清除
  return (
    <div className="flex-1 flex flex-col overflow-hidden min-h-0">
      <VideoCourseEmbedded subjectId={subjectId} bookId={bookId} jumpTo={jumpTo} onJumpConsumed={onJumpConsumed} onOpenHandwriting={onOpenHandwriting} />
    </div>
  );
}

// =====================================================
// LectureCourseTabOld（已棄用，保留備用）
// =====================================================
function _LectureCourseTabOld({ subjectId }: { subjectId?: number }) {
  const [selectedCourse, setSelectedCourse] = React.useState<null | {
    courseId: number;
    courseName: string;
    teacherName: string;
    lectureTeacherId: number;
    description?: string;
    pointCost: number;
    isUnlocked: boolean;
    accessMode: string;
  }>(null);
  const [messages, setMessages] = React.useState<{ role: "user" | "assistant"; content: string }[]>([]);
  const [input, setInput] = React.useState("");
  const [isAsking, setIsAsking] = React.useState(false);
  const [selectedMaterialIds, setSelectedMaterialIds] = React.useState<number[]>([]);
  const bottomRef = React.useRef<HTMLDivElement>(null);

  // 取得課程清單
  const { data: courses = [], isLoading: coursesLoading } = trpc.lectureCourses.getBySubject.useQuery(
    subjectId ? { subjectId } : undefined,
    { enabled: true }
  );

  // 取得課程大綱（講義列表）
  const { data: outline } = trpc.lectureCourses.getCourseOutline.useQuery(
    { courseId: selectedCourse?.courseId ?? 0 },
    { enabled: !!selectedCourse?.courseId && selectedCourse.isUnlocked }
  );

  // 解鎖課程
  const unlockMutation = trpc.lectureCourses.unlockCourse.useMutation({
    onSuccess: () => {
      toast.success("課程已解鎖！");
    },
    onError: (err) => toast.error("解鎖失敗：" + err.message),
  });

  // AI 問答
  const chatMutation = trpc.teacherMaterials.chat.useMutation({
    onSuccess: (data) => {
      setMessages(prev => [...prev, { role: "assistant", content: data.answer }]);
      setIsAsking(false);
    },
    onError: (err) => {
      toast.error("提問失敗：" + err.message);
      setIsAsking(false);
    },
  });

  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isAsking]);

  const handleSend = () => {
    const q = input.trim();
    if (!q || isAsking || !selectedCourse) return;
    setMessages(prev => [...prev, { role: "user", content: q }]);
    setInput("");
    setIsAsking(true);
    chatMutation.mutate({
      teacherId: selectedCourse.lectureTeacherId,
      materialIds: selectedMaterialIds.length > 0 ? selectedMaterialIds : undefined,
      message: q,
      conversationHistory: messages.slice(-6).map(m => ({ role: m.role, content: m.content })),
    });
  };

  // 課程列表畫面
  if (!selectedCourse) {
    return (
      <div className="flex flex-col h-full">
        <div className="px-4 py-3 border-b border-border flex items-center gap-2">
          <GraduationCap className="w-4 h-4 text-primary" />
          <span className="text-sm font-medium">智能影音</span>
          {subjectId && <Badge variant="outline" className="text-xs ml-auto">類科相關課程</Badge>}
        </div>
        {coursesLoading ? (
          <div className="flex-1 flex items-center justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : courses.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground p-8">
            <GraduationCap className="w-12 h-12 opacity-30" />
            <p className="text-sm text-center">目前沒有可用的函授課程</p>
            {!subjectId && <p className="text-xs text-center opacity-70">請先選擇類科進入書本頁面</p>}
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {courses.map((course: any) => (
              <div
                key={course.courseId}
                className="border border-border rounded-xl p-4 hover:border-primary/40 hover:bg-primary/5 transition-all cursor-pointer"
                onClick={() => setSelectedCourse(course)}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="text-sm font-semibold text-foreground truncate">{course.courseName}</h3>
                      {course.isUnlocked ? (
                        <Badge className="text-xs bg-green-100 text-green-700 border-green-200 flex-shrink-0"><Unlock className="w-3 h-3 mr-1" />已解鎖</Badge>
                      ) : course.pointCost > 0 ? (
                        <Badge variant="outline" className="text-xs flex-shrink-0"><Lock className="w-3 h-3 mr-1" />{course.pointCost}點</Badge>
                      ) : (
                        <Badge className="text-xs bg-blue-100 text-blue-700 border-blue-200 flex-shrink-0">免費</Badge>
                      )}
                    </div>
                    {course.teacherName && <p className="text-xs text-muted-foreground">講師：{course.teacherName}</p>}
                    {course.description && <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{course.description}</p>}
                  </div>
                  <ChevronRight className="w-4 h-4 text-muted-foreground flex-shrink-0 mt-0.5" />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // 課程詳情 + AI 問答畫面
  return (
    <div className="flex flex-col h-full">
      {/* 頂部列 */}
      <div className="px-4 py-3 border-b border-border flex items-center gap-2">
        <button onClick={() => { setSelectedCourse(null); setMessages([]); }} className="text-muted-foreground hover:text-foreground">
          <ChevronLeft className="w-4 h-4" />
        </button>
        <GraduationCap className="w-4 h-4 text-primary" />
        <div className="flex-1 min-w-0">
          <span className="text-sm font-medium truncate block">{selectedCourse.courseName}</span>
          {selectedCourse.teacherName && <span className="text-xs text-muted-foreground">{selectedCourse.teacherName} 講師</span>}
        </div>
        {!selectedCourse.isUnlocked && selectedCourse.pointCost > 0 && (
          <Button size="sm" variant="outline" className="text-xs flex-shrink-0"
            onClick={() => unlockMutation.mutate({ courseId: selectedCourse.courseId })}
            disabled={unlockMutation.isPending}
          >
            {unlockMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Unlock className="w-3 h-3" />}
            解鎖 {selectedCourse.pointCost}點
          </Button>
        )}
      </div>

      {/* 課程內容區 */}
      {!selectedCourse.isUnlocked && selectedCourse.pointCost > 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-4 p-8">
          <Lock className="w-12 h-12 text-muted-foreground opacity-40" />
          <p className="text-sm text-muted-foreground text-center">此課程需要 {selectedCourse.pointCost} 點解鎖</p>
          <Button onClick={() => unlockMutation.mutate({ courseId: selectedCourse.courseId })} disabled={unlockMutation.isPending}>
            {unlockMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Unlock className="w-4 h-4 mr-2" />}
            立即解鎖
          </Button>
        </div>
      ) : (
        <div className="flex flex-1 overflow-hidden min-h-0">
          {/* 左側：講義列表 */}
          {outline && outline.materials.length > 0 && (
            <div className="w-52 flex-shrink-0 border-r border-border overflow-y-auto">
              <div className="px-3 py-2 border-b border-border">
                <p className="text-xs font-medium text-muted-foreground">講義列表</p>
              </div>
              <div className="p-2 space-y-1">
                {outline.materials.map((m: any) => (
                  <button
                    key={m.id}
                    onClick={() => setSelectedMaterialIds(prev => prev.includes(m.id) ? prev.filter(id => id !== m.id) : [...prev, m.id])}
                    className={`w-full text-left px-2 py-1.5 rounded-lg text-xs transition-colors ${
                      selectedMaterialIds.includes(m.id)
                        ? "bg-primary/10 text-primary font-medium"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <PlayCircle className="w-3 h-3 flex-shrink-0" />
                      <span className="truncate">{m.title}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 右側：AI 問答 */}
          <div className="flex-1 flex flex-col min-w-0">
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full gap-3 text-muted-foreground">
                  <Bot className="w-10 h-10 opacity-30" />
                  <p className="text-sm text-center">可以针對講義內容提問</p>
                  {outline && outline.materials.length > 0 && (
                    <p className="text-xs text-center opacity-70">左側可選擇特定講義限定範圍</p>
                  )}
                </div>
              ) : (
                messages.map((msg, i) => (
                  <div key={i} className={`flex gap-2 ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                    {msg.role === "assistant" && (
                      <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                        <Bot className="w-4 h-4 text-primary" />
                      </div>
                    )}
                    <div className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      msg.role === "user"
                        ? "bg-primary text-primary-foreground rounded-tr-sm"
                        : "bg-card border border-border rounded-tl-sm"
                    }`}>
                      {msg.role === "assistant"
                        ? <div className="prose prose-sm max-w-none dark:prose-invert"><Streamdown>{msg.content}</Streamdown></div>
                        : <p className="whitespace-pre-wrap">{msg.content}</p>
                      }
                    </div>
                  </div>
                ))
              )}
              {isAsking && (
                <div className="flex gap-2 justify-start">
                  <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <Bot className="w-4 h-4 text-primary" />
                  </div>
                  <div className="bg-card border border-border rounded-2xl rounded-tl-sm px-4 py-3 text-sm text-muted-foreground flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />思考中...
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* 輸入區 */}
            <div className="border-t border-border p-3">
              {selectedMaterialIds.length > 0 && (
                <div className="flex items-center gap-1.5 mb-2 flex-wrap">
                  <span className="text-xs text-muted-foreground">限定範圍：</span>
                  {selectedMaterialIds.map(id => {
                    const m = outline?.materials.find((mat: any) => mat.id === id);
                    return m ? (
                      <Badge key={id} variant="secondary" className="text-xs flex items-center gap-1">
                        {m.title.slice(0, 12)}{m.title.length > 12 ? '...' : ''}
                        <button onClick={() => setSelectedMaterialIds(prev => prev.filter(mid => mid !== id))}><X className="w-3 h-3" /></button>
                      </Badge>
                    ) : null;
                  })}
                  <button className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setSelectedMaterialIds([])}>清除</button>
                </div>
              )}
              <div className="flex gap-2">
                <input
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
                  placeholder="针對講義內容提問..."
                  disabled={isAsking}
                  className="flex-1 text-sm px-3 py-2 rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50"
                />
                <button
                  onClick={handleSend}
                  disabled={!input.trim() || isAsking}
                  className="w-9 h-9 rounded-lg bg-primary text-primary-foreground flex items-center justify-center disabled:opacity-50 flex-shrink-0"
                >
                  {isAsking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AIClassroomTab({ bookId, subjectId }: { bookId: number; subjectId?: number }) {
  const [phase, setPhase] = useState<ClassroomPhase>("select");
  const [selectedChapterId, setSelectedChapterId] = useState<number | null>(null);
  const [selectedChapterTitle, setSelectedChapterTitle] = useState("");
  const [conversation, setConversation] = useState<ConversationItem[]>([]);
  const [currentQuiz, setCurrentQuiz] = useState<QuizData | null>(null);
  const [currentKP, setCurrentKP] = useState<KnowledgePointData | null>(null);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [knowledgePointIndex, setKnowledgePointIndex] = useState(1);
  const [totalKPs, setTotalKPs] = useState(3);
  const [lessonSummary, setLessonSummary] = useState("");
  const [userInput, setUserInput] = useState("");
  const [showExplanations, setShowExplanations] = useState(false);
  const [answeredQuiz, setAnsweredQuiz] = useState<QuizData | null>(null); // 保存已答題的選擇題，feedback 階段用
  const [pendingNextKP, setPendingNextKP] = useState<{ kp: KnowledgePointData; quiz: QuizData | null; index: number; total: number } | null>(null); // 等同學按「下一題」才顯示的下一個知識點
  const [selectedBookId, setSelectedBookId] = useState<number>(bookId); // 目前選擇的書本（預設為傳入的 bookId）
  // 訊息螢光筆高亮：key=conversation index, value=高亮文字陣列
  const [msgHighlights, setMsgHighlights] = useState<Record<number, { text: string; color: string }[]>>({});
  const [hlMode, setHlMode] = useState(false); // 螢光筆模式開關
  const [hlColor, setHlColor] = useState("#FFFF00"); // 目前螢光筆顏色
  const [selectionPopup, setSelectionPopup] = useState<{ x: number; y: number; msgIdx: number; text: string } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  // 套用螢光筆標記
  const handleApplyHighlight = (msgIdx: number, text: string, color: string) => {
    setMsgHighlights(prev => ({
      ...prev,
      [msgIdx]: [...(prev[msgIdx] ?? []), { text, color }],
    }));
    setSelectionPopup(null);
    window.getSelection()?.removeAllRanges();
  };

  // HighlightedContent：將高亮文字包裹 mark 標籤
  function HighlightedContent({ content, highlights }: { content: string; highlights: { text: string; color: string }[] }) {
    let html = content;
    highlights.forEach(({ text, color }) => {
      const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      html = html.replace(new RegExp(escaped, 'g'), `<mark style="background:${color};padding:0 2px;border-radius:2px">${text}</mark>`);
    });
    return <div className="prose prose-sm max-w-none dark:prose-invert" dangerouslySetInnerHTML={{ __html: html }} />;
  }

  const scrollToBottom = () => setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 100);

  const utils = trpc.useUtils();

  // 依選擇的書本 ID 查詢章節
  const { data: chapters, isLoading: chaptersLoading } = trpc.tutorChat.getChapters.useQuery(
    { bookId: selectedBookId },
    { enabled: selectedBookId > 0 }
  );

  // 取得同類科的所有書本
  const { data: subjectBooks } = trpc.tutorPublic.getBooksBySubject.useQuery(
    { subjectId },
    { enabled: !!subjectId }
  );
  const selectedBook = subjectBooks?.find(b => b.id === selectedBookId);

  const startLessonMutation = trpc.aiClassroom.startLesson.useMutation({
    onSuccess: (data) => {
      setKnowledgePointIndex(data.knowledgePointIndex);
      setTotalKPs(data.totalKnowledgePoints);

      // 老師尚未備課
      if (data.lessonPhase === "noData") {
        setPhase("noData");
        return;
      }

      // 正常開始課堂
      if (data.knowledgePoint) {
        // 先加入前面已學過的知識點（繼續上次時才有），預設收合
        const prevItems: ConversationItem[] = (data.previousKPs ?? []).map(prev => ({
          role: "teacher" as const,
          content: `**【知識點 ${prev.index}/${data.totalKnowledgePoints}】**\n${prev.content}`,
          kp: { title: prev.title, content: prev.content },
          quiz: prev.quiz ?? undefined,
          isCollapsed: true, // 歷史知識點預設收合
        }));
        const kpMsg = `${data.intro}\n\n**【知識點 ${data.knowledgePointIndex}/${data.totalKnowledgePoints}】**\n${data.knowledgePoint.content}`;
        setConversation([...prevItems, { role: "teacher", content: kpMsg, kp: data.knowledgePoint }]);
        setCurrentKP(data.knowledgePoint);
      }
      setCurrentQuiz(data.quiz);
      setPhase("quiz");
      scrollToBottom();
    },
    onError: () => {
      setPhase("select");
    },
  });

  const submitAnswerMutation = trpc.aiClassroom.submitAnswer.useMutation({
    onSuccess: (data) => {
      // 不加入 AI 評語，選項解析已足夠
      setKnowledgePointIndex(data.knowledgePointIndex);
      setTotalKPs(data.totalKnowledgePoints);

      if (data.lessonPhase === "summary") {
        setLessonSummary(data.lessonSummary ?? "");
        setCurrentQuiz(null);
        setPhase("summary");
        if (selectedChapterId) {
          recordProgressMutation.mutate({ bookId: selectedBookId, chapterId: selectedChapterId, isCorrect: null, isCompleted: true });
        }
      } else if (data.knowledgePoint) {
        // 繼續下一個知識點：存入 pendingNextKP，等同學按「下一題」才顯示
        setPendingNextKP({ kp: data.knowledgePoint, quiz: data.quiz, index: data.knowledgePointIndex, total: data.totalKnowledgePoints });
        // 保持 feedback 階段，等同學按「下一題」
        setPhase("feedback");
      } else {
        // knowledgePoint 為 null 但後端沒有回傳 summary（edge case）：視為課程結束
        setLessonSummary(`恭喜你完成本章節的學習！`);
        setCurrentQuiz(null);
        setPhase("summary");
        if (selectedChapterId) {
          recordProgressMutation.mutate({ bookId: selectedBookId, chapterId: selectedChapterId, isCorrect: null, isCompleted: true });
        }
      }
      scrollToBottom();
    },
    onError: () => {
      // 若 API 失敗，仍保持 feedback 階段但顯示「換章節」按鈕讓學生可以離開
      setPhase("feedback");
    },
  });

  const askQuestionMutation = trpc.aiClassroom.askQuestion.useMutation({
    onSuccess: (data) => {
      setConversation(prev => [...prev, { role: "teacher", content: data.content, isQA: true }]);
      // 問完老師後維持原本的 phase（不強制設回 quiz，避免覆蓋 feedback 階段的「下一題」按鈕）
      setUserInput("");
      scrollToBottom();
    },
  });

  const recordProgressMutation = trpc.aiClassroom.recordProgress.useMutation({
    onSuccess: () => {
      utils.aiClassroom.getMyRecords.invalidate({ bookId: selectedBookId });
    },
  });

  const { data: myRecords } = trpc.aiClassroom.getMyRecords.useQuery(
    { bookId: selectedBookId },
    { enabled: selectedBookId > 0 }
  );
  const recordMap = new Map(myRecords?.map(r => [r.chapterId, r]) ?? []);

  const handleStartLesson = async (chapterId: number, chapterTitle: string, forceFromStart = false) => {
    setSelectedChapterId(chapterId);
    setSelectedChapterTitle(chapterTitle);
    setConversation([]);
    setCurrentQuiz(null);
    setCurrentKP(null);
    setSelectedAnswer(null);
    setAnsweredQuiz(null);
    setShowExplanations(false);
    setKnowledgePointIndex(1);
    setLessonSummary("");
    setPendingNextKP(null);
    setPhase("loading");

    // 查詢上次進度
    let startFromIndex = 1;
    if (!forceFromStart) {
      try {
        const progress = await utils.aiClassroom.getLastProgress.fetch({ bookId: selectedBookId, chapterId });
        if (progress && progress.lastKnowledgePointIndex > 0 && !progress.isCompleted) {
          startFromIndex = progress.lastKnowledgePointIndex;
        }
      } catch (e) {
        // 如果查詢失敗，從第 1 個開始
        startFromIndex = 1;
      }
    }

    startLessonMutation.mutate({ bookId: selectedBookId, chapterId, startFromIndex });
  };

  const handleSelectAnswer = (label: string) => {
    if (selectedAnswer || !selectedChapterId || !currentQuiz) return;
    setSelectedAnswer(label);
    setShowExplanations(true);
    setAnsweredQuiz(currentQuiz); // 保存當前題目，避免 submitAnswer 回來後被新 quiz 覆蓋
    const isCorrect = label.toUpperCase() === currentQuiz.correctAnswer.toUpperCase();
    const answerText = currentQuiz.options.find(o => o.label === label)?.text ?? label;
    // 不加入「我選 X」對話泡泡，選項區塊本身已清楚顯示
    setKpCollapsedForQuiz(false); // 作答後自動展開知識點，方便對照答案復習
    setPhase("feedback");
    scrollToBottom();

    // 記錄進度（包含當前知識點索引）
        recordProgressMutation.mutate({ bookId: selectedBookId, chapterId: selectedChapterId, isCorrect, knowledgePointIndex });

    submitAnswerMutation.mutate({
      bookId: selectedBookId,
      chapterId: selectedChapterId,
      userAnswer: label,
      correctAnswer: currentQuiz.correctAnswer,
      knowledgePointIndex,
    });
  };

  const saveNotesMutation = trpc.savedNotes.save.useMutation({
    onSuccess: () => {
      toast.success("知識點已儲存到智能筆記！");
      // 讓智能筆記頁面切過去時資料是最新的
      utils.savedNotes.list.invalidate();
      utils.savedNotes.getFolders.invalidate();
      utils.savedNotes.getCategories.invalidate();
      utils.savedNotes.totalCount.invalidate();
    },
    onError: (err) => toast.error("儲存失敗：" + err.message),
  });

  const handleSaveKPToNotes = (kp: KnowledgePointData, quiz?: QuizData, selectedAnswer?: string) => {
    // 如果有選擇題，將選項和解析一起存入筆記
    let quizContent = "";
    if (quiz) {
      quizContent = `\n\n---\n\n## 📝 測驗題目\n\n**${quiz.question}**\n\n`;
      quiz.options.forEach(opt => {
        const isSelected = selectedAnswer === opt.label;
        const isCorrect = opt.label.toUpperCase() === quiz.correctAnswer.toUpperCase();
        const marker = isCorrect ? ' ✅' : isSelected ? ' ❌' : '';
        quizContent += `- **${opt.label}.** ${opt.text}${marker}\n`;
        if (opt.explanation && (isCorrect || isSelected)) {
          quizContent += `  > ${opt.explanation}\n`;
        }
      });
      quizContent += `\n**正確答案：${quiz.correctAnswer}**`;
    }
    saveNotesMutation.mutate({
      bookId: selectedBookId,
      chapterId: selectedChapterId ?? undefined,
      title: `【知識點】${kp.title}`,
      content: `## ${kp.title}\n\n${kp.content}${quizContent}`,
      subjectName: selectedChapterTitle || undefined,
      folderName: "智能課堂", // 自動歸類到「智能課堂」資料夾
    });
  };

  const handleAskFreeQuestion = () => {
    if (!userInput.trim() || !selectedChapterId) return;
    const studentMsg: ConversationItem = { role: "student", content: userInput.trim() };
    setConversation(prev => [...prev, studentMsg]);
    setPhase("feedback"); // 等待老師回答
    askQuestionMutation.mutate({
      bookId: selectedBookId,
      chapterId: selectedChapterId,
      question: userInput.trim(),
      conversationHistory: [...conversation, studentMsg].map(m => ({ role: m.role, content: m.content })),
    });
    setUserInput("");
  };

  const handleRestart = () => {
    setPhase("select");
    setConversation([]);
    setSelectedChapterId(null);
    setSelectedChapterTitle("");
    setCurrentQuiz(null);
    setAnsweredQuiz(null);
    setCurrentKP(null);
    setSelectedAnswer(null);
    setShowExplanations(false);
    setKnowledgePointIndex(1);
    setLessonSummary("");
    setPendingNextKP(null);
    setQuizRevealed(false);
    setKpCollapsedForQuiz(false);
  };

  // 同學按「下一題」按鈕：顯示下一個知識點
  const handleNextQuestion = () => {
    if (!pendingNextKP) return;
    const { kp, quiz, index, total } = pendingNextKP;
    const kpMsg = `**【知識點 ${index}/${total}】**\n${kp.content}`;
    // 將已答的 quiz 存入上一條知識點訊息，方便收合後再查看
    setConversation(prev => {
      const updated = [...prev];
      // 找到最後一條 teacher 訊息（知識點），將 answeredQuiz 存入
      for (let i = updated.length - 1; i >= 0; i--) {
        if (updated[i].role === "teacher" && updated[i].kp) {
          updated[i] = { ...updated[i], quiz: answeredQuiz ?? undefined, selectedAnswer: selectedAnswer ?? undefined };
          break;
        }
      }
      return [...updated, { role: "teacher", content: kpMsg, kp }];
    });
    setCurrentKP(kp);
    setCurrentQuiz(quiz);
    setAnsweredQuiz(null);
    setSelectedAnswer(null);
    setShowExplanations(false);
    setPendingNextKP(null);
    setPhase("quiz");
    setQuizRevealed(false); // 下一個知識點重置，需再次點「考考我」
    setKpCollapsedForQuiz(false);
    scrollToBottom();
  };

  const isLoading = startLessonMutation.isPending || submitAnswerMutation.isPending || askQuestionMutation.isPending;
  const mainChapters = chapters?.filter(c => !c.parentChapterId) ?? [];
  const [expandedChapters, setExpandedChapters] = useState<Set<number>>(() => new Set());
  const [expandedSubChapters, setExpandedSubChapters] = useState<Set<number>>(() => new Set());
  const toggleSubExpand = (id: number) => setExpandedSubChapters(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });
  const [expandedQuizzes, setExpandedQuizzes] = useState<Set<number>>(() => new Set()); // 收合的已答 quiz（key = conversation index）
  const toggleQuizExpand = (idx: number) => setExpandedQuizzes(prev => { const s = new Set(prev); s.has(idx) ? s.delete(idx) : s.add(idx); return s; });
  const [expandedHistory, setExpandedHistory] = useState<Set<number>>(() => new Set()); // 展開的歷史知識點（key = conversation index）
  const toggleHistoryExpand = (idx: number) => setExpandedHistory(prev => { const s = new Set(prev); s.has(idx) ? s.delete(idx) : s.add(idx); return s; });
  const [quizRevealed, setQuizRevealed] = useState(false); // 同學是否已點「考考我」展開題目
  const [kpCollapsedForQuiz, setKpCollapsedForQuiz] = useState(false); // 考考我後知識點是否已摺疊
  const toggleExpand = (id: number) => setExpandedChapters(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-4" onClick={() => { if (selectionPopup) setSelectionPopup(null); }}>
      {/* 螢光筆選取 Popup */}
      {selectionPopup && (
        <div
          className="fixed z-50 flex gap-1 bg-white dark:bg-zinc-800 border border-border rounded-xl shadow-lg px-2 py-1.5"
          style={{ left: selectionPopup.x, top: selectionPopup.y, transform: 'translate(-50%, -100%)' }}
          onClick={e => e.stopPropagation()}
        >
          {["#FFFF00", "#90EE90", "#FFB6C1", "#87CEEB", "#FFA500"].map(c => (
            <button
              key={c}
              className="w-6 h-6 rounded-full border-2 border-white shadow-sm hover:scale-110 transition-transform"
              style={{ background: c }}
              onClick={() => handleApplyHighlight(selectionPopup.msgIdx, selectionPopup.text, c)}
            />
          ))}
        </div>
      )}
      {/* 選擇章節 */}
      {phase === "select" && (
        <div>
          <div className="text-center mb-8">
            <div className="w-16 h-16 rounded-2xl bg-violet-500/10 flex items-center justify-center mx-auto mb-4">
              <ClipboardList className="w-8 h-8 text-violet-500" />
            </div>
            <h2 className="text-xl font-bold mb-2">AI 智能課堂</h2>
            <p className="text-muted-foreground text-sm whitespace-nowrap">
              選擇一個章節，AI 老師主動講解重點知識並出題測驗，帶你一步一步學會
            </p>
          </div>

          {/* 書本下拉選單已移除：智能課堂只顯示當前書本的章節 */}

          {chaptersLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-14 rounded-xl bg-muted animate-pulse" />
              ))}
            </div>
          ) : mainChapters.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <p>此書本尚無可用章節</p>
            </div>
          ) : (
            <div className="space-y-2">
              {mainChapters.map((ch) => {
                const subChapters = chapters?.filter(c => c.parentChapterId === ch.id) ?? [];
                const hasSubChapters = subChapters.length > 0;
                const isExpanded = expandedChapters.has(ch.id);
                // 大章節本身的進度（無子節時才顯示）
                const rec = recordMap.get(ch.id);
                const accuracy = rec && rec.totalQuestions > 0 ? Math.round((rec.correctCount / rec.totalQuestions) * 100) : null;
                const hasProgress = rec && (rec.lastKnowledgePointIndex ?? 0) > 0;
                return (
                  <div key={ch.id} className="rounded-xl border border-border overflow-hidden">
                    {/* 大章節標題列 */}
                    <div
                      className={`px-4 py-3.5 flex items-center gap-3 ${hasSubChapters ? 'cursor-pointer hover:bg-muted/50' : 'hover:border-blue-400 hover:bg-blue-500/5'} transition-all group`}
                      onClick={hasSubChapters ? () => toggleExpand(ch.id) : undefined}
                    >
                      <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center flex-shrink-0 group-hover:bg-blue-500/20 transition-colors">
                        <span className="text-xs font-bold text-blue-600">{ch.chapterNumber}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm truncate">{ch.title}</p>
                        {hasSubChapters ? (
                          <p className="text-xs text-muted-foreground mt-0.5">{subChapters.length} 個小節</p>
                        ) : ch.summary ? (
                          <p className="text-xs text-muted-foreground truncate mt-0.5">{ch.summary}</p>
                        ) : null}
                      </div>
                      {hasSubChapters ? (
                        <ChevronRight className={`w-4 h-4 text-muted-foreground flex-shrink-0 transition-transform ${isExpanded ? 'rotate-90' : ''}`} />
                      ) : rec ? (
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          {rec.isCompleted ? (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-medium">✓ 完成{accuracy !== null ? ` · 理解 ${accuracy}%` : ''}</span>
                          ) : (rec.lastKnowledgePointIndex ?? 0) > 0 ? (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-medium">學到 {rec.lastKnowledgePointIndex}{accuracy !== null ? ` · ${accuracy}%` : ''}</span>
                          ) : (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-700 font-medium">進行中</span>
                          )}
                        </div>
                      ) : null}
                    </div>
                    {/* 無子節：直接顯示開始按鈕 */}
                    {!hasSubChapters && (
                      hasProgress ? (
                        <div className="px-4 pb-3 flex gap-2">
                          <button onClick={() => handleStartLesson(ch.id, ch.title, false)} className="flex-1 text-xs py-1.5 rounded-lg border border-blue-400 text-blue-600 font-medium hover:bg-blue-50 transition-colors">
                            ▶ 繼續上次（第 {rec!.lastKnowledgePointIndex} 題）
                          </button>
                          <button onClick={() => handleStartLesson(ch.id, ch.title, true)} className="flex-1 text-xs py-1.5 rounded-lg border border-border text-muted-foreground hover:bg-muted transition-colors">
                            從頭開始
                          </button>
                        </div>
                      ) : (
                        <div className="px-4 pb-3">
                          <button onClick={() => handleStartLesson(ch.id, ch.title, false)} className="w-full text-xs py-1.5 rounded-lg border border-border text-muted-foreground hover:bg-muted transition-colors flex items-center justify-center gap-1">
                            開始學習 <ChevronRight className="w-3 h-3" />
                          </button>
                        </div>
                      )
                    )}
                    {/* 有子節：展開後顯示子節列表 */}
                    {hasSubChapters && isExpanded && (
                      <div className="border-t border-border bg-muted/20">
                        {subChapters.map((sub) => {
                          const subRec = recordMap.get(sub.id);
                          const subAccuracy = subRec && subRec.totalQuestions > 0 ? Math.round((subRec.correctCount / subRec.totalQuestions) * 100) : null;
                          const subHasProgress = subRec && (subRec.lastKnowledgePointIndex ?? 0) > 0;
                          // 第三層：此子節下是否還有子節（節）
                          const grandChildren = chapters?.filter(c => c.parentChapterId === sub.id) ?? [];
                          const hasGrandChildren = grandChildren.length > 0;
                          const isSubExpanded = expandedSubChapters.has(sub.id);
                          return (
                            <div key={sub.id} className="border-b border-border/50 last:border-b-0">
                              <div
                                className={`px-4 py-3 flex items-center gap-3 ${hasGrandChildren ? 'cursor-pointer hover:bg-muted/50' : ''} transition-all`}
                                onClick={hasGrandChildren ? () => toggleSubExpand(sub.id) : undefined}
                              >
                                <div className="w-1.5 h-1.5 rounded-full bg-blue-400 flex-shrink-0 ml-2" />
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm truncate">{sub.title}</p>
                                  {hasGrandChildren && (
                                    <p className="text-xs text-muted-foreground mt-0.5">{grandChildren.length} 個小節</p>
                                  )}
                                </div>
                                {hasGrandChildren ? (
                                  <ChevronRight className={`w-3.5 h-3.5 text-muted-foreground flex-shrink-0 transition-transform ${isSubExpanded ? 'rotate-90' : ''}`} />
                                ) : subRec ? (
                                  <div className="flex items-center gap-1.5 flex-shrink-0">
                                    {subRec.isCompleted ? (
                                      <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-medium">✓ 完成{subAccuracy !== null ? ` · 理解 ${subAccuracy}%` : ''}</span>
                                    ) : (subRec.lastKnowledgePointIndex ?? 0) > 0 ? (
                                      <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-medium">學到 {subRec.lastKnowledgePointIndex}{subAccuracy !== null ? ` · ${subAccuracy}%` : ''}</span>
                                    ) : (
                                      <span className="text-xs px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-700 font-medium">進行中</span>
                                    )}
                                  </div>
                                ) : null}
                              </div>
                              {/* 第二層無子節：顯示開始按鈕 */}
                              {!hasGrandChildren && (
                                <div className="px-4 pb-3 flex gap-2">
                                  {subHasProgress ? (
                                    <>
                                      <button onClick={() => handleStartLesson(sub.id, sub.title, false)} className="flex-1 text-xs py-1.5 rounded-lg border border-blue-400 text-blue-600 font-medium hover:bg-blue-50 transition-colors">
                                        ▶ 繼續上次（第 {subRec!.lastKnowledgePointIndex} 題）
                                      </button>
                                      <button onClick={() => handleStartLesson(sub.id, sub.title, true)} className="flex-1 text-xs py-1.5 rounded-lg border border-border text-muted-foreground hover:bg-muted transition-colors">
                                        從頭開始
                                      </button>
                                    </>
                                  ) : (
                                    <button onClick={() => handleStartLesson(sub.id, sub.title, false)} className="flex-1 text-xs py-1.5 rounded-lg border border-border text-muted-foreground hover:bg-muted transition-colors flex items-center justify-center gap-1">
                                      開始學習 <ChevronRight className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              )}
                              {/* 第三層：展開後顯示孫節 */}
                              {hasGrandChildren && isSubExpanded && (
                                <div className="border-t border-border/30 bg-muted/30">
                                  {grandChildren.map((grand) => {
                                    const grandRec = recordMap.get(grand.id);
                                    const grandAccuracy = grandRec && grandRec.totalQuestions > 0 ? Math.round((grandRec.correctCount / grandRec.totalQuestions) * 100) : null;
                                    const grandHasProgress = grandRec && (grandRec.lastKnowledgePointIndex ?? 0) > 0;
                                    return (
                                      <div key={grand.id} className="border-b border-border/30 last:border-b-0">
                                        <div className="px-4 py-2.5 flex items-center gap-3">
                                          <div className="w-1 h-1 rounded-full bg-indigo-300 flex-shrink-0 ml-6" />
                                          <div className="flex-1 min-w-0">
                                            <p className="text-sm truncate text-muted-foreground">{grand.title}</p>
                                          </div>
                                          {grandRec && (
                                            <div className="flex items-center gap-1.5 flex-shrink-0">
                                              {grandRec.isCompleted ? (
                                                <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-medium">✓ 完成{grandAccuracy !== null ? ` · ${grandAccuracy}%` : ''}</span>
                                              ) : (grandRec.lastKnowledgePointIndex ?? 0) > 0 ? (
                                                <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-medium">學到 {grandRec.lastKnowledgePointIndex}</span>
                                              ) : (
                                                <span className="text-xs px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-700 font-medium">進行中</span>
                                              )}
                                            </div>
                                          )}
                                        </div>
                                        <div className="px-4 pb-2.5 pl-12 flex gap-2">
                                          {grandHasProgress ? (
                                            <>
                                              <button onClick={() => handleStartLesson(grand.id, grand.title, false)} className="flex-1 text-xs py-1.5 rounded-lg border border-blue-400 text-blue-600 font-medium hover:bg-blue-50 transition-colors">
                                                ▶ 繼續上次（第 {grandRec!.lastKnowledgePointIndex} 題）
                                              </button>
                                              <button onClick={() => handleStartLesson(grand.id, grand.title, true)} className="flex-1 text-xs py-1.5 rounded-lg border border-border text-muted-foreground hover:bg-muted transition-colors">
                                                從頭開始
                                              </button>
                                            </>
                                          ) : (
                                            <button onClick={() => handleStartLesson(grand.id, grand.title, false)} className="flex-1 text-xs py-1.5 rounded-lg border border-border text-muted-foreground hover:bg-muted transition-colors flex items-center justify-center gap-1">
                                              開始學習 <ChevronRight className="w-3 h-3" />
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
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
          )}
        </div>
      )}

      {/* 載入中 */}
      {phase === "loading" && (
        <div className="flex flex-col items-center justify-center py-20 gap-4">
          <div className="w-16 h-16 rounded-2xl bg-violet-500/10 flex items-center justify-center">
            <Loader2 className="w-8 h-8 text-violet-500 animate-spin" />
          </div>
          <div className="text-center">
            <p className="font-semibold text-sm">AI 老師正在備課中...</p>
            <p className="text-xs text-muted-foreground mt-1">正在準備「{selectedChapterTitle}」的課堂內容</p>
          </div>
        </div>
      )}

      {/* 老師尚未備課 */}
      {phase === "noData" && (
        <div className="flex flex-col items-center justify-center py-20 gap-4">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/10 flex items-center justify-center">
            <BookOpen className="w-8 h-8 text-amber-500" />
          </div>
          <div className="text-center">
            <p className="font-semibold text-sm">老師尚未備課</p>
            <p className="text-xs text-muted-foreground mt-1">「{selectedChapterTitle}」還沒有備課資料，請老師先到後台備課。</p>
          </div>
          <Button variant="outline" size="sm" onClick={handleRestart}>
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />選擇其他章節
          </Button>
        </div>
      )}

      {/* 課堂進行中（quiz / feedback / summary） */}
      {(phase === "quiz" || phase === "feedback" || phase === "summary" || phase === "teaching") && (
        <div className="space-y-4">
          {/* 課堂標題列 */}
          <div className="flex items-center justify-between sticky top-0 bg-background/95 backdrop-blur py-2 z-10">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-violet-500/10 flex items-center justify-center">
                <ClipboardList className="w-4 h-4 text-violet-500" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">AI 課堂</p>
                <p className="text-sm font-semibold truncate max-w-[200px]">{selectedChapterTitle}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {phase !== "summary" && (
                <div className="flex items-center gap-1.5">
                  {Array.from({ length: totalKPs }).map((_, i) => (
                    <div key={i} className={`w-2 h-2 rounded-full transition-colors ${i < knowledgePointIndex ? "bg-violet-500" : "bg-muted"}`} />
                  ))}
                  <span className="text-xs text-muted-foreground ml-1">{knowledgePointIndex}/{totalKPs}</span>
                </div>
              )}
              <Button variant="ghost" size="sm" className="text-xs gap-1" onClick={handleRestart}>
                <ArrowLeft className="w-3.5 h-3.5" />換章節
              </Button>
            </div>
          </div>

          {/* 對話記錄 */}
          <div className="space-y-4">
            {conversation.map((item, i) => {
              // 判斷是否為最後一個 teacher 訊息（用來嵌入選擇題）
              // isLastTeacher: 最後一個「知識點」teacher 訊息（排除問老師的 QA 回答）
              const lastKPTeacherIdx = conversation.map((c, idx) => (c.role === "teacher" && !c.isQA) ? idx : -1).filter(x => x >= 0).at(-1);
              const isLastTeacher = item.role === "teacher" && !item.isQA && i === lastKPTeacherIdx;
              const showInlineQuiz = isLastTeacher && (phase === "quiz" || phase === "feedback");
              const displayQuiz = phase === "feedback" ? answeredQuiz : currentQuiz;
              const hasAnswered = !!selectedAnswer;

              return (
                <div key={i} className={`flex gap-3 ${item.role === "student" ? "justify-end" : "justify-start"}`}>
                  {item.role === "teacher" && (
                    <div className="w-8 h-8 rounded-full bg-violet-500/10 border border-violet-200 flex items-center justify-center flex-shrink-0 mt-1">
                      <Bot className="w-4 h-4 text-violet-600" />
                    </div>
                  )}
                  <div className={`${item.role === "teacher" ? "max-w-[96%]" : "max-w-[85%]"} rounded-2xl px-4 py-3 ${item.role === "teacher" ? "text-base" : "text-sm"} ${
                    item.role === "teacher"
                      ? "bg-card border border-border rounded-tl-sm"
                      : item.isCorrect === true
                      ? "bg-green-500/10 border border-green-300 text-green-800 rounded-tr-sm"
                      : item.isCorrect === false
                      ? "bg-red-500/10 border border-red-300 text-red-800 rounded-tr-sm"
                      : "bg-primary text-primary-foreground rounded-tr-sm"
                  }`}>
                    {item.role === "teacher" ? (
                      <div>
                        {/* 歷史知識點：預設收合，點擊可展開 */}
                        {item.isCollapsed && !expandedHistory.has(i) ? (
                          <button
                            onClick={() => toggleHistoryExpand(i)}
                            className="w-full flex items-center justify-between px-3 py-2 text-xs text-muted-foreground hover:text-foreground hover:bg-muted/30 rounded-lg transition-colors"
                          >
                            <span className="flex items-center gap-1.5">
                              <span className="text-base">📖</span>
                              <span className="font-medium">{item.kp?.title ?? item.content.slice(0, 30)}</span>
                            </span>
                            <span className="text-muted-foreground/60">▼ 展開</span>
                          </button>
                        ) : (
                          <div>
                            {item.isCollapsed && (
                              <button
                                onClick={() => toggleHistoryExpand(i)}
                                className="w-full flex items-center justify-between px-1 pb-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
                              >
                                <span className="flex items-center gap-1.5">
                                  <span className="text-base">📖</span>
                                  <span className="font-medium">{item.kp?.title ?? item.content.slice(0, 30)}</span>
                                </span>
                                <span className="text-muted-foreground/60">▲ 收合</span>
                              </button>
                            )}
                            {/* 當「考考我」已點且知識點摺疊時，只顯示標題 */}
                            {showInlineQuiz && kpCollapsedForQuiz ? (
                              <button
                                onClick={() => setKpCollapsedForQuiz(false)}
                                className="w-full flex items-center justify-between px-3 py-2 mb-2 text-xs text-muted-foreground hover:text-foreground hover:bg-muted/30 rounded-lg transition-colors border border-border/30"
                              >
                                <span className="flex items-center gap-1.5">
                                  <span className="text-base">📖</span>
                                  <span className="font-medium">{item.kp?.title ?? '知識點'}</span>
                                  <span className="text-muted-foreground/40 text-xs">（作答後可展開複習）</span>
                                </span>
                                <span className="text-muted-foreground/60">▼ 展開</span>
                              </button>
                            ) : (
                              <div
                                className="relative"
                                onMouseUp={(e) => {
                                  if (!hlMode) return;
                                  const sel = window.getSelection();
                                  if (!sel || sel.isCollapsed || !sel.toString().trim()) { setSelectionPopup(null); return; }
                                  const text = sel.toString().trim();
                                  const range = sel.getRangeAt(0);
                                  const rect = range.getBoundingClientRect();
                                  setSelectionPopup({ x: rect.left + rect.width / 2, y: rect.top - 8, msgIdx: i, text });
                                }}
                                onTouchEnd={(e) => {
                                  if (!hlMode) return;
                                  setTimeout(() => {
                                    const sel = window.getSelection();
                                    if (!sel || sel.isCollapsed || !sel.toString().trim()) { setSelectionPopup(null); return; }
                                    const text = sel.toString().trim();
                                    const range = sel.getRangeAt(0);
                                    const rect = range.getBoundingClientRect();
                                    setSelectionPopup({ x: rect.left + rect.width / 2, y: rect.top - 8, msgIdx: i, text });
                                  }, 50);
                                }}
                              >
                                {/* 螢光筆模式：將高亮文字包裹 mark 標籤 */}
                                {hlMode && msgHighlights[i]?.length > 0 ? (
                                  <HighlightedContent
                                    content={item.content}
                                    highlights={msgHighlights[i]}
                                  />
                                ) : (
                                  <Streamdown>{item.content}</Streamdown>
                                )}
                              </div>
                            )}
                            {/* 嵌入式選擇題：只在最後一個 teacher 訊息且 quiz/feedback 階段顯示 */}
                            {showInlineQuiz && displayQuiz && !(phase === "quiz" && isLoading) && (
                              <div className="mt-3 pt-3 border-t border-border/50">
                                {/* 未點「考考我」時，顯示摺疊的考考我按鈕 */}
                                {!quizRevealed ? (
                                  <button
                                    onClick={() => { setQuizRevealed(true); setKpCollapsedForQuiz(true); }}
                                    className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/60 hover:bg-blue-100/60 hover:border-blue-400 transition-all text-blue-700 font-semibold text-sm"
                                  >
                                    <span className="text-lg">📝</span>
                                    <span>考考我！點我開始作答</span>
                                    <span className="text-xs text-blue-500/70 font-normal">（知識點會自動摺疊）</span>
                                  </button>
                                ) : (
                                <div className="p-3 rounded-xl border border-blue-200 bg-blue-50/40">
                                  <div className="flex items-center gap-2 mb-2">
                                    <div className="w-5 h-5 rounded-md bg-blue-500 flex items-center justify-center">
                                      <span className="text-white text-xs font-bold">❓</span>
                                    </div>
                                    <p className="text-xs font-semibold text-blue-700">📝 考考你</p>
                                  </div>
                                  <p className="text-sm font-semibold mb-3 leading-relaxed text-foreground">{displayQuiz.question}</p>
                                  <div className="grid grid-cols-1 gap-1.5">
                                    {displayQuiz.options.map((opt, optIdx) => {
                                      const isSelected = selectedAnswer === opt.label;
                                      const isCorrectOpt = opt.label.toUpperCase() === displayQuiz.correctAnswer.toUpperCase();
                                      return (
                                        <div key={`quiz-${i}-${opt.label}-${optIdx}`}>
                                          <button
                                            onClick={() => handleSelectAnswer(opt.label)}
                                            disabled={hasAnswered}
                                            className={`w-full text-left px-3 py-2 rounded-xl border-2 transition-all text-xs flex items-center gap-3 ${
                                              hasAnswered
                                                ? isCorrectOpt
                                                  ? "border-emerald-400 bg-emerald-50 text-emerald-900"
                                                  : isSelected
                                                  ? "border-amber-400 bg-amber-50 text-amber-900"
                                                  : "border-border/40 bg-muted/20 text-muted-foreground"
                                                : "border-blue-100 bg-white hover:border-blue-400 hover:bg-blue-50 cursor-pointer"
                                            }`}
                                          >
                                            <span className={`w-6 h-6 rounded-md flex items-center justify-center text-xs font-bold flex-shrink-0 ${
                                              hasAnswered
                                                ? isCorrectOpt
                                                  ? "bg-emerald-500 text-white"
                                                  : isSelected
                                                  ? "bg-amber-400 text-white"
                                                  : "bg-muted/50 text-muted-foreground"
                                                : "bg-blue-100 text-blue-700"
                                            }`}>{opt.label}</span>
                                            <span className="flex-1">{opt.text}</span>
                                            {hasAnswered && isCorrectOpt && <Check className="w-4 h-4 text-emerald-600 flex-shrink-0" />}
                                            {hasAnswered && isSelected && !isCorrectOpt && <span className="text-amber-500 text-sm flex-shrink-0">✗</span>}
                                          </button>
                                          {showExplanations && hasAnswered && opt.explanation && (
                                            <div className={`mt-1 ml-9 px-3 py-2 rounded-lg text-xs leading-relaxed border ${
                                              isCorrectOpt
                                                ? "bg-emerald-50 border-emerald-100 text-emerald-800"
                                                : isSelected
                                                ? "bg-amber-50 border-amber-100 text-amber-800"
                                                : "bg-muted/30 border-border/20 text-muted-foreground"
                                            }`}>
                                              <span className="font-semibold mr-1">{isCorrectOpt ? "✓ 正確：" : isSelected ? "✗ 提示：" : "提示："}</span>
                                              {opt.explanation}
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                  {/* 下一題按鈕 + 加到智能筆記 */}
                                  {phase === "feedback" && !isLoading && (
                                    <div className="mt-3 flex items-center justify-between gap-2">
                                      <button
                                        onClick={() => currentKP && handleSaveKPToNotes(currentKP, answeredQuiz ?? undefined, selectedAnswer ?? undefined)}
                                        disabled={saveNotesMutation.isPending || !currentKP}
                                        className="flex items-center gap-1.5 text-xs text-violet-600 hover:text-violet-800 transition-colors disabled:opacity-50"
                                      >
                                        <BookMarked className="w-3.5 h-3.5" />
                                        {saveNotesMutation.isPending ? "儲存中..." : "有疑問？加到智能筆記"}
                                      </button>
                                      {pendingNextKP && (
                                        <Button
                                          size="sm"
                                          className="bg-blue-600 hover:bg-blue-700 text-white gap-1.5"
                                          onClick={handleNextQuestion}
                                        >
                                          下一題 <ArrowRight className="w-3.5 h-3.5" />
                                        </Button>
                                      )}
                                    </div>
                                  )}
                                </div>
                                )}
                              </div>
                            )}
                            {/* 知識點訊息：顯示已答題收合卡片 + 儲存筆記按鈕 */}
                            {item.kp && item.content.includes(`【知識點`) && (
                              <div className="mt-2 pt-2 border-t border-border/50 space-y-2">
                                {/* 已答題收合卡片 */}
                                {item.quiz && (
                                  <div className="rounded-xl border border-blue-100 bg-blue-50/30 overflow-hidden">
                                    <button
                                      onClick={() => toggleQuizExpand(i)}
                                      className="w-full flex items-center justify-between px-3 py-2 text-xs text-blue-700 hover:bg-blue-50/60 transition-colors"
                                    >
                                      <span className="flex items-center gap-1.5">
                                        <span className="text-base">📝</span>
                                        <span className="font-medium">答題記錄：{item.quiz.question.slice(0, 30)}{item.quiz.question.length > 30 ? '...' : ''}</span>
                                      </span>
                                      <span className="text-blue-400">{expandedQuizzes.has(i) ? '▲ 收合' : '▼ 展開'}</span>
                                    </button>
                                    {expandedQuizzes.has(i) && (
                                      <div className="px-3 pb-3">
                                        <p className="text-sm font-semibold mb-2 text-foreground">{item.quiz.question}</p>
                                        <div className="space-y-1.5">
                                          {item.quiz.options.map((opt, optIdx) => {
                                            const isSelected = item.selectedAnswer === opt.label;
                                            const isCorrectOpt = opt.label.toUpperCase() === item.quiz!.correctAnswer.toUpperCase();
                                            return (
                                              <div key={`history-${i}-${opt.label}-${optIdx}`}>
                                                <div className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs ${
                                                  isCorrectOpt
                                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                                    : isSelected
                                                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                                                    : 'border-border/30 bg-muted/20 text-muted-foreground'
                                                }`}>
                                                  <span className={`w-5 h-5 rounded flex items-center justify-center text-xs font-bold flex-shrink-0 ${
                                                    isCorrectOpt ? 'bg-emerald-500 text-white' : isSelected ? 'bg-amber-400 text-white' : 'bg-muted/50 text-muted-foreground'
                                                  }`}>{opt.label}</span>
                                                  <span className="flex-1">{opt.text}</span>
                                                  {isCorrectOpt && <Check className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />}
                                                  {isSelected && !isCorrectOpt && <span className="text-amber-500">✗</span>}
                                                </div>
                                                {opt.explanation && (isCorrectOpt || isSelected) && (
                                                  <div className={`mt-1 ml-7 px-2 py-1.5 rounded text-xs leading-relaxed ${
                                                    isCorrectOpt ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'
                                                  }`}>
                                                    {opt.explanation}
                                                  </div>
                                                )}
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                )}
                                <button
                                  onClick={() => handleSaveKPToNotes(item.kp!, item.quiz, item.selectedAnswer)}
                                  disabled={saveNotesMutation.isPending}
                                  className="flex items-center gap-1.5 text-xs text-violet-600 hover:text-violet-800 transition-colors"
                                >
                                  <BookMarked className="w-3.5 h-3.5" />
                                  {saveNotesMutation.isPending ? "儲存中..." : "儲存到智能筆記"}
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <p>{item.content}</p>
                    )}
                  </div>
                  {item.role === "student" && (
                    <div className="w-8 h-8 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center flex-shrink-0 mt-1">
                      <User className="w-4 h-4 text-primary" />
                    </div>
                  )}
                </div>
              );
            })}

            {/* 載入中：feedback 階段 submitAnswer 在背景執行，不顯示 loading 避免干擾解析閱讀 */}
            {isLoading && phase !== "feedback" && (
              <div className="flex gap-3">
                <div className="w-8 h-8 rounded-full bg-violet-500/10 border border-violet-200 flex items-center justify-center flex-shrink-0">
                  <Bot className="w-4 h-4 text-violet-600" />
                </div>
                <div className="bg-card border border-border rounded-2xl rounded-tl-sm px-4 py-3">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="w-4 h-4 animate-spin text-violet-500" />
                    <span>老師正在思考中...</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 選擇題已移入最後一個 teacher 訊息卡片內部 */}

          {/* 問老師輸入框已移至對話底部 sticky 區塊 */}

          {/* 課程結束 */}
          {phase === "summary" && !isLoading && (
            <div className="mt-4 p-5 rounded-2xl border border-green-200 bg-green-500/5">
              <div className="text-center mb-4">
                <div className="w-14 h-14 rounded-2xl bg-green-500/10 flex items-center justify-center mx-auto mb-3">
                  <Check className="w-7 h-7 text-green-600" />
                </div>
                <p className="font-bold text-lg mb-1">🎉 課程完成！</p>
                <p className="text-sm text-muted-foreground">你已完成「{selectedChapterTitle}」的學習</p>
              </div>
              {lessonSummary && (
                <div className="mb-4 p-3 rounded-xl bg-background border border-border text-sm">
                  <Streamdown>{lessonSummary}</Streamdown>
                </div>
              )}
              <div className="flex gap-2 justify-center">
                <Button variant="outline" onClick={handleRestart}>選擇其他章節</Button>
                <Button onClick={() => handleStartLesson(selectedChapterId!, selectedChapterTitle)}>
                  再上一次
                </Button>
              </div>
            </div>
          )}

          {/* 問老師輸入框已移除，改用「加到智能筆記」功能 */}

          <div ref={bottomRef} />
        </div>
      )}
    </div>
  );
}

// =====================================================
// InlineNotesTab：智能筆記（內嵌版，不需跳頁）
// =====================================================
function InlineNotesTab({ bookId: _bookId, subjectId: _subjectId, subjectName, onSwitchToLecture, initialShowVideoQA, onGoToBook, onGoToLecture, isTabVisible }: { bookId: number; subjectId?: number; subjectName?: string; onSwitchToLecture?: (unitId: number, timeSec: number) => void; initialShowVideoQA?: boolean; onGoToBook?: (page: number) => void; onGoToLecture?: (page: number) => void; isTabVisible?: (key: string) => boolean }) {
  // ── 型別 ──
  type MarkType = "highlight" | "color" | "underline" | "bold" | "annotation";
  interface NoteHighlight {
    id: string; start: number; end: number; color: string;
    markType?: MarkType; bold?: boolean; annotation?: string; text: string;
  }
  const HIGHLIGHT_COLORS_NOTE = [
    { label: "黃色", value: "#fef08a", text: "#713f12" },
    { label: "綠色", value: "#bbf7d0", text: "#14532d" },
    { label: "藍色", value: "#bfdbfe", text: "#1e3a8a" },
    { label: "粉色", value: "#fbcfe8", text: "#831843" },
    { label: "橘色", value: "#fed7aa", text: "#7c2d12" },
  ];
  const TEXT_COLORS_NOTE = [
    { label: "紅色", value: "#dc2626" }, { label: "藍色", value: "#2563eb" },
    { label: "綠色", value: "#16a34a" }, { label: "橘色", value: "#ea580c" }, { label: "紫色", value: "#9333ea" },
  ];

  // ── State ──
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [keyword, setKeyword] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [activeCategory, setActiveCategory] = useState<string | null>(subjectName || null);
  const [activeFolder, setActiveFolder] = useState<string | null | undefined>(undefined);
  const [activeAiNoteKind, setActiveAiNoteKind] = useState<'all' | 'answer' | 'comparison'>('all');
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [renamingFolder, setRenamingFolder] = useState<string | null>(null);
  const [renameInput, setRenameInput] = useState("");
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleInput, setTitleInput] = useState("");
  const [noteInput, setNoteInput] = useState("");
  const [editingNote, setEditingNote] = useState(false);
  const [highlights, setHighlights] = useState<NoteHighlight[]>([]);
  const highlightSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [noteImages, setNoteImages] = useState<string[]>([]);
  const [uploadingImage, setUploadingImage] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [aiQuestion, setAiQuestion] = useState("");
  const [aiHistory, setAiHistory] = useState<Array<{ role: "user" | "ai"; content: string }>>([])
  const aiBottomRef = useRef<HTMLDivElement>(null);
  // OCR 辨識相關
  const [ocrResult, setOcrResult] = useState<{ text: string; imageBase64: string } | null>(null);
  const [isOcrLoading, setIsOcrLoading] = useState(false);
  // 函授收藏
  const [showVideoSavedQA, setShowVideoSavedQA] = useState(initialShowVideoQA ?? true);
  // AI 回覆內容收合
  const [aiContentCollapsed, setAiContentCollapsed] = useState(false);
  // 側欄收合
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  // 繪圖板
  const [showNoteDrawing, setShowNoteDrawing] = useState(false);
  // 手寫筆記
  const [showDrawingNotes, setShowDrawingNotes] = useState(false);
  const [drawingLightboxUrl, setDrawingLightboxUrl] = useState<string | null>(null);
  // 問老師
  const [showAskTeacherDialog, setShowAskTeacherDialog] = useState(false);
  const [askTeacherText, setAskTeacherText] = useState("");
  const [askTeacherDone, setAskTeacherDone] = useState(false);

  const utils = trpc.useUtils();

  // ── Queries ──
  const bookId = _bookId; // 當前書本 ID，用於篩選科目和資料夾
  const subjectId = _subjectId; // 函授類科 ID，用於篩選函授收藏
  const { data: categories = [] } = trpc.savedNotes.getCategories.useQuery(
    bookId > 0 ? { bookId } : undefined
  );
  // 手寫筆記查詢
  const { data: drawingNotesList = [], isLoading: drawingNotesLoading } = trpc.pdfImageNotes.listByBook.useQuery(
    { bookId },
    { enabled: bookId > 0 && showDrawingNotes }
  );
  const deleteDrawingNoteMutation = trpc.pdfImageNotes.delete.useMutation({
    onSuccess: () => { toast.success('已刪除'); utils.pdfImageNotes.listByBook.invalidate(); },
    onError: (e) => toast.error('刪除失敗：' + e.message),
  });
  const videoQAInput = useMemo(() => subjectId ? { subjectId } : (bookId ? { bookId } : undefined), [subjectId, bookId]);
  const { data: videoSavedQAList = [], isLoading: videoQALoading, refetch: refetchVideoQA } = trpc.videoCourseStudent.listSavedQA.useQuery(
    { ...(videoQAInput ?? {}), pageSize: 200 } as { subjectId?: number; bookId?: number; pageSize?: number },
    { enabled: !!subjectId || !!bookId }
  );
  const deleteVideoQAMutation = trpc.videoCourseStudent.deleteSavedQA.useMutation({
    onSuccess: () => { toast.success('已刪除'); utils.videoCourseStudent.listSavedQA.invalidate(); },
    onError: (e) => toast.error('刪除失敗：' + e.message),
  });
  // 函授收藏互動功能 state
  const [expandedQAIds, setExpandedQAIds] = useState<Set<number>>(new Set()); // 展開的收藏 IDs（支援多則同時展開）
  const [qaSearchQuery, setQaSearchQuery] = useState(''); // 搜尋關鍵字
  // lectureJumpTo 已移到父元件 TutorChat，透過 onSwitchToLecture prop 觸發
  const [qaManageMode, setQaManageMode] = useState(false); // 批次管理模式
  const [selectedQAIds, setSelectedQAIds] = useState<Set<number>>(new Set()); // 已勾選的 IDs
  const batchDeleteVideoQAMutation = trpc.videoCourseStudent.deleteSavedQA.useMutation({
    onSuccess: () => { toast.success('已刪除選取的收藏'); utils.videoCourseStudent.listSavedQA.invalidate(); setSelectedQAIds(new Set()); },
    onError: (e) => toast.error('刪除失敗：' + e.message),
  });
  const [qaHighlights, setQaHighlights] = useState<Record<number, NoteHighlight[]>>({}); // 螢光筆 key=qaId
  const [qaNotes, setQaNotes] = useState<Record<number, string>>({}); // 補充文字 key=qaId
  const [qaFollowUps, setQaFollowUps] = useState<Record<number, Array<{question: string; answer: string; screenshotUrl?: string; createdAt?: string}>>>({}); // 追問記錄
  const [qaFollowInput, setQaFollowInput] = useState<Record<number, string>>({}); // 追問輸入框
  const [qaNotesEditing, setQaNotesEditing] = useState<Record<number, boolean>>({}); // 補充文字是否編輯中
  const [qaFollowLoading, setQaFollowLoading] = useState<Record<number, boolean>>({}); // 追問載入中
  const updateSavedQAMutation = trpc.videoCourseStudent.updateSavedQA.useMutation({
    onSuccess: () => utils.videoCourseStudent.listSavedQA.invalidate(),
    onError: (e) => toast.error('儲存失敗：' + e.message),
  });
  const followUpSavedQAMutation = trpc.videoCourseStudent.followUpSavedQA.useMutation({
    onError: (e) => toast.error('追問失敗：' + e.message),
  // dummy to avoid lint
  });
  // 初始化函授收藏的螢光筆和補充資料（用 useEffect 避免 render 期間呼叫 setState）
  useEffect(() => {
    if (!videoSavedQAList || (videoSavedQAList as any[]).length === 0) return;
    // 預設折疊（不自動展開），使用者可手動點擊展開每則收藏
    setQaHighlights(prev => {
      const next = { ...prev };
      (videoSavedQAList as any[]).forEach((qa: any) => {
        if (!(qa.id in next)) next[qa.id] = qa.highlights ? JSON.parse(qa.highlights) : [];
      });
      return next;
    });
    setQaNotes(prev => {
      const next = { ...prev };
      (videoSavedQAList as any[]).forEach((qa: any) => {
        if (!(qa.id in next)) next[qa.id] = qa.notes || '';
      });
      return next;
    });
    setQaFollowUps(prev => {
      const next = { ...prev };
      (videoSavedQAList as any[]).forEach((qa: any) => {
        if (!(qa.id in next)) next[qa.id] = qa.followUpQa ? JSON.parse(qa.followUpQa) : [];
      });
      return next;
    });
  }, [videoSavedQAList]);
  const handleQaFollowUp = async (qaId: number) => {
    const question = qaFollowInput[qaId]?.trim();
    if (!question) return;
    setQaFollowLoading(prev => ({ ...prev, [qaId]: true }));
    try {
      const result = await followUpSavedQAMutation.mutateAsync({ id: qaId, question });
      const newFollowUps = result.followUpQa ? JSON.parse(result.followUpQa) : [];
      setQaFollowUps(prev => ({ ...prev, [qaId]: newFollowUps }));
      setQaFollowInput(prev => ({ ...prev, [qaId]: '' }));
    } finally {
      setQaFollowLoading(prev => ({ ...prev, [qaId]: false }));
    }
  };
  const handleQaHighlight = (qaId: number, h: NoteHighlight) => {
    const newHighlights = [...(qaHighlights[qaId] || []), h];
    setQaHighlights(prev => ({ ...prev, [qaId]: newHighlights }));
    updateSavedQAMutation.mutate({ id: qaId, highlights: JSON.stringify(newHighlights) });
  };
  const handleQaNoteSave = (qaId: number) => {
    updateSavedQAMutation.mutate({ id: qaId, notes: qaNotes[qaId] || '' });
    setQaNotesEditing(prev => ({ ...prev, [qaId]: false }));
    toast.success('補充文字已儲存');
  };
  const uploadQAImageMutation = trpc.videoCourseStudent.uploadQAImage.useMutation({
    onError: (e) => toast.error('圖片上傳失敗：' + e.message),
  });
  const handleQaImageUpload = async (qaId: number, file: File) => {
    try {
      const base64Data = await compressImage(file, 1920, 0.8);
      const result = await uploadQAImageMutation.mutateAsync({ filename: file.name, contentType: 'image/jpeg', base64Data });
      const qa = (videoSavedQAList as any[]).find((q: any) => q.id === qaId);
      const existing = qa?.extraImages ? JSON.parse(qa.extraImages) : [];
      const newImages = [...existing, result.url];
      updateSavedQAMutation.mutate({ id: qaId, extraImages: JSON.stringify(newImages) });
      toast.success('圖片已上傳');
    } catch (e) {
      toast.error('圖片上傳失敗');
    }
  };
  const { data: folderRows = [] } = trpc.savedNotes.getFolders.useQuery(
    bookId > 0 ? { bookId } : undefined
  );
  const { data: totalCountData } = trpc.savedNotes.totalCount.useQuery(
    bookId > 0 ? { bookId } : undefined
  );
  // 有 folderName 時不傳 subjectName，因為智能課堂等資料夾的筆記 subjectName 是章節名稱而非科目名稱
  const { data: notes = [], isLoading } = trpc.savedNotes.list.useQuery(
    { keyword: keyword || undefined, subjectName: (activeFolder === undefined || activeFolder === null) ? (activeCategory || undefined) : undefined, folderName: activeFolder, pageSize: 200, bookId: bookId > 0 ? bookId : undefined }
  );
  const isAiComparisonNote = useCallback((note: { title?: string | null; question?: string | null; content?: string | null }) => {
    const text = `${note.title ?? ''} ${note.question ?? ''} ${note.content ?? ''}`;
    return /比較分析|分析比較/.test(text);
  }, []);
  const getAiNoteDateKey = useCallback((createdAt: string) => {
    const date = new Date(`${createdAt}${createdAt.includes('Z') ? '' : 'Z'}`);
    if (Number.isNaN(date.getTime())) return createdAt.slice(0, 10).replace(/-/g, '/');
    return date.toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' });
  }, []);
  const getAiNoteLabel = useCallback((note: { title?: string | null; question?: string | null; content?: string | null }) => {
    if (isAiComparisonNote(note)) return '比較分析';
    const text = `${note.title ?? ''} ${note.question ?? ''} ${note.content ?? ''}`;
    const providerMatch = text.match(/AI\s*筆記\s*[（(]\s*([^）)]+)\s*[）)]/i);
    return providerMatch ? `AI 筆記 (${providerMatch[1].trim()})` : (note.title || 'AI 筆記');
  }, [isAiComparisonNote]);
  const displayedNotes = useMemo(() => {
    if (activeFolder !== 'AI 筆記') return notes;
    if (activeAiNoteKind === 'comparison') return notes.filter(n => isAiComparisonNote(n));
    if (activeAiNoteKind === 'answer') return notes.filter(n => !isAiComparisonNote(n));
    return notes;
  }, [notes, activeFolder, activeAiNoteKind, isAiComparisonNote]);
  const aiNoteGroups = useMemo(() => {
    const groups = new Map<string, typeof displayedNotes>();
    displayedNotes.forEach((note) => {
      const key = getAiNoteDateKey(note.createdAt);
      const current = groups.get(key) ?? [];
      current.push(note);
      groups.set(key, current);
    });
    return Array.from(groups.entries()).map(([date, items]) => ({ date, items }));
  }, [displayedNotes, getAiNoteDateKey]);
  const { data: selectedNote, isLoading: noteLoading } = trpc.savedNotes.get.useQuery(
    { id: selectedId! }, { enabled: !!selectedId }
  );
  // 比較分析：取得同一 groupId 的所有筆記（各 AI 回答）
  const selectedNoteGroupId = (selectedNote as any)?.groupId as string | null | undefined;
  const { data: compareGroupNotes = [] } = trpc.savedNotes.getByGroupId.useQuery(
    { groupId: selectedNoteGroupId! },
    { enabled: !!selectedNoteGroupId && isAiComparisonNote(selectedNote ?? {}) }
  );
  const [compareDetailTab, setCompareDetailTab] = useState<string>('compare');
  // 問老師標記：查詢筆記列表中哪些有提問/已回覆
  const noteIds = useMemo(() => notes.map((n) => n.id), [notes]);
  const { data: noteAskStatus = {} } = trpc.askTeacher.getNoteStatus.useQuery(
    { noteIds },
    { enabled: noteIds.length > 0, refetchInterval: 30000 }
  );
  // 查詢當前選取筆記的提問和老師回覆
  const { data: noteQuestions = [], refetch: refetchNoteQuestions } = trpc.askTeacher.listMine.useQuery(
    { noteId: selectedId! },
    { enabled: !!selectedId, refetchInterval: 30000 }
  );

  useEffect(() => {
    if (selectedNote?.highlights) {
      try { setHighlights(JSON.parse(selectedNote.highlights)); } catch { setHighlights([]); }
    } else { setHighlights([]); }
    if (selectedNote?.noteImages) {
      try { setNoteImages(JSON.parse(selectedNote.noteImages)); } catch { setNoteImages([]); }
    } else { setNoteImages([]); }
  }, [selectedNote?.id]);

  // ── Mutations ──
  const updateMutation = trpc.savedNotes.update.useMutation({
    onSuccess: () => {
      utils.savedNotes.list.invalidate(); utils.savedNotes.get.invalidate({ id: selectedId! });
      utils.savedNotes.getFolders.invalidate(); utils.savedNotes.getCategories.invalidate();
      setEditingTitle(false); setEditingNote(false);
    },
  });
  // 專用於螢光筆儲存，無副作用（不觸發 setEditingTitle/setEditingNote）
  const updateHighlightsMutation = trpc.savedNotes.updateHighlights.useMutation();
  const deleteMutation = trpc.savedNotes.delete.useMutation({
    onSuccess: () => { utils.savedNotes.list.invalidate(); utils.savedNotes.getCategories.invalidate(); utils.savedNotes.totalCount.invalidate(); setSelectedId(null); toast.success("已刪除"); },
  });
  const batchDeleteMutation = trpc.savedNotes.batchDelete.useMutation({
    onSuccess: (data) => {
      utils.savedNotes.list.invalidate(); utils.savedNotes.getCategories.invalidate(); utils.savedNotes.totalCount.invalidate();
      setSelectedIds(new Set()); setSelectMode(false);
      if (selectedIds.has(selectedId!)) setSelectedId(null);
      toast.success(`已刪除 ${data.count} 則筆記`);
    },
  });
  const deleteAllMutation = trpc.savedNotes.deleteAll.useMutation({
    onSuccess: () => {
      utils.savedNotes.list.invalidate(); utils.savedNotes.getCategories.invalidate(); utils.savedNotes.totalCount.invalidate();
      setSelectedId(null); setSelectedIds(new Set()); setSelectMode(false); toast.success("已清空");
    },
  });
  const deleteAllVideoQAMutation = trpc.videoCourseStudent.deleteAllSavedQA.useMutation({
    onSuccess: () => { utils.videoCourseStudent.listSavedQA.invalidate(); toast.success("已刪除全部智能影音收藏"); },
    onError: (e) => toast.error('刪除失敗：' + e.message),
  });
  const deleteFolderMutation = trpc.savedNotes.deleteFolder.useMutation({
    onSuccess: () => {
      utils.savedNotes.list.invalidate(); utils.savedNotes.getFolders.invalidate(); utils.savedNotes.getCategories.invalidate(); utils.savedNotes.totalCount.invalidate();
      if (activeFolder !== null) setActiveFolder(null); toast.success("資料夾已刪除，筆記已移回未分類");
    },
  });
  const createFolderMutation = trpc.savedNotes.createFolder.useMutation({
    onSuccess: (_data, variables) => {
      utils.savedNotes.getFolders.invalidate(); setActiveFolder(variables.folderName);
      setNewFolderName(""); setShowNewFolderInput(false); toast.success(`資料夾「${variables.folderName}」已建立`);
    },
    onError: () => toast.error("資料夾建立失敗"),
  });
  const renameFolderMutation = trpc.savedNotes.renameFolder.useMutation({
    onSuccess: (_data, variables) => {
      utils.savedNotes.getFolders.invalidate(); utils.savedNotes.list.invalidate(); utils.savedNotes.getCategories.invalidate();
      if (activeFolder === variables.oldName) setActiveFolder(variables.newName);
      setRenamingFolder(null); setRenameInput(""); toast.success(`資料夾已更名為「${variables.newName}」`);
    },
    onError: () => toast.error("更名失敗"),
  });
  const uploadNoteImageMutation = trpc.savedNotes.uploadNoteImage.useMutation({
    onSuccess: (data) => { setNoteImages(data.images); setUploadingImage(false); utils.savedNotes.get.invalidate({ id: selectedId! }); toast.success("截圖已儲存"); },
    onError: () => { setUploadingImage(false); toast.error("截圖上傳失敗"); },
  });
  const noteOcrMutation = trpc.tutorChat.ocrImage.useMutation({
    onSuccess: (data) => { setIsOcrLoading(false); if (data.text) setOcrResult(prev => prev ? { ...prev, text: data.text } : null); },
    onError: () => { setIsOcrLoading(false); },
  });
  const askAiMutation = trpc.savedNotes.askAI.useMutation({
    onSuccess: (data) => { setAiHistory(prev => [...prev, { role: "ai", content: data.answer }]); setTimeout(() => aiBottomRef.current?.scrollIntoView({ behavior: "smooth" }), 100); },
    onError: (err) => toast.error("失敗：" + err.message),
  });
  const askTeacherUtils = trpc.useUtils();
  const askTeacherMutation = trpc.askTeacher.ask.useMutation({
    onSuccess: () => {
      setAskTeacherDone(true);
      setAskTeacherText("");
      // 刷新提問列表和筆記標記
      askTeacherUtils.askTeacher.listMine.invalidate({ noteId: selectedId! });
      askTeacherUtils.askTeacher.getNoteStatus.invalidate({ noteIds: noteIds });
    },
    onError: (err) => toast.error("提問失敗：" + err.message),
  });

  // ── Handlers ──
  const handleAddHighlight = useCallback((h: NoteHighlight) => {
    setHighlights((prev) => {
      const next = [...prev, h];
      if (highlightSaveTimer.current) clearTimeout(highlightSaveTimer.current);
      highlightSaveTimer.current = setTimeout(() => {
        if (selectedId) updateHighlightsMutation.mutate({ id: selectedId, highlights: JSON.stringify(next) });
      }, 800);
      return next;
    });
    toast.success("標記已儲存", { duration: 1200 });
  }, [selectedId, updateHighlightsMutation]);

  const removeHighlight = (id: string) => {
    setHighlights((prev) => {
      const next = prev.filter((h) => h.id !== id);
      if (selectedId) updateHighlightsMutation.mutate({ id: selectedId, highlights: JSON.stringify(next) });
      return next;
    });
  };

  const uploadImageBase64 = (base64: string, mimeType: string, triggerOcr = false) => {
    if (!selectedId) return;
    setUploadingImage(true);
    uploadNoteImageMutation.mutate({ noteId: selectedId, imageBase64: base64, mimeType });
    if (triggerOcr) {
      setIsOcrLoading(true);
      setOcrResult({ text: "", imageBase64: base64 });
      noteOcrMutation.mutate({ imageBase64: base64, bookTitle: "" });
    }
  };

  const handleImagePaste = (e: React.ClipboardEvent) => {
    e.stopPropagation(); // 阻止事件冒泡到外層全域監聽器
    const items = Array.from(e.clipboardData.items);
    const imgItem = items.find((i) => i.type.startsWith("image/"));
    if (!imgItem) return;
    e.preventDefault();
    const blob = imgItem.getAsFile();
    if (!blob) return;
    compressImage(blob, 1920, 0.8).then((dataUrl) => {
      uploadImageBase64(dataUrl, 'image/jpeg', true);
    }).catch(() => {
      const reader = new FileReader();
      reader.onload = () => uploadImageBase64(reader.result as string, imgItem.type, true);
      reader.readAsDataURL(blob);
    });
    toast.info("截圖上傳中，AI 辨識文字...");
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    files.forEach((f) => {
      compressImage(f, 1920, 0.8).then((dataUrl) => {
        uploadImageBase64(dataUrl, 'image/jpeg');
      }).catch(() => {
        const reader = new FileReader();
        reader.onload = () => uploadImageBase64(reader.result as string, f.type);
        reader.readAsDataURL(f);
      });
    });
    e.target.value = "";
  };

  const removeNoteImage = (url: string) => {
    if (!selectedId) return;
    const updated = noteImages.filter((u) => u !== url);
    setNoteImages(updated);
    updateMutation.mutate({ id: selectedId, noteImages: JSON.stringify(updated) });
  };

  const handleAskAi = () => {
    if (!aiQuestion.trim() || !selectedNote) return;
    const q = aiQuestion.trim();
    setAiHistory(prev => [...prev, { role: "user", content: q }]);
    setAiQuestion("");
    setTimeout(() => aiBottomRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
    askAiMutation.mutate({ noteId: selectedNote.id, question: q });
  };

  const handleSelectNote = (id: number) => { setSelectedId(id); setAiHistory([]); setEditingNote(false); setEditingTitle(false); };
  const toggleSelect = (id: number) => { setSelectedIds((prev) => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; }); };
  const selectAll = () => setSelectedIds(new Set(displayedNotes.map((n) => n.id)));
  const clearSelect = () => setSelectedIds(new Set());

  // ── 把 Markdown 轉成「純文字 + 行樣式」，保持字元 offset 不變 ──
  // 回傳：{ plainText: string（用於 offset 計算）, lines: { text: string; style: 'h1'|'h2'|'h3'|'bold-line'|'normal'; startOffset: number }[] }
  function parseMarkdownToLines(raw: string): { plainText: string; lines: { text: string; style: string; startOffset: number; inlineBolds: { start: number; end: number }[] }[] } {
    // 先把 \r\n 統一成 \n
    const normalized = raw.replace(/\r\n/g, '\n');
    const rawLines = normalized.split('\n');
    const lines: { text: string; style: string; startOffset: number; inlineBolds: { start: number; end: number }[]; imageUrl?: string }[] = [];
    let offset = 0;
    for (const rawLine of rawLines) {
      let text = rawLine;
      let style = 'normal';
      let imageUrl: string | undefined;
      // 圖片語法 ![alt](url)
      const imgMatch = text.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
      if (imgMatch) { imageUrl = imgMatch[2]; style = 'image'; text = ''; }
      // 標題
      else if (/^###\s+/.test(text)) { text = text.replace(/^###\s+/, ''); style = 'h3'; }
      else if (/^##\s+/.test(text)) { text = text.replace(/^##\s+/, ''); style = 'h2'; }
      else if (/^#\s+/.test(text)) { text = text.replace(/^#\s+/, ''); style = 'h1'; }
      // 列表符號（保留文字，移除 * / - 前綴）
      else if (/^[\*\-]\s+/.test(text)) { text = text.replace(/^[\*\-]\s+/, '• '); style = 'list'; }
      else if (/^\d+\.\s+/.test(text)) { style = 'list'; }
      // 計算 inline bold 位置（基於去掉標題符號後的 text）
      const inlineBolds: { start: number; end: number }[] = [];
      let plainText = text;
      // 找出所有 **...** 的位置，記錄 plain offset（去掉 ** 符號後的位置）
      let searchText = text;
      let plainOffset = 0;
      let searchOffset = 0;
      while (true) {
        const startIdx = searchText.indexOf('**', searchOffset);
        if (startIdx === -1) break;
        const endIdx = searchText.indexOf('**', startIdx + 2);
        if (endIdx === -1) break;
        // 在 plainText 中，startIdx 之前有幾個 ** 對已被移除
        const boldText = searchText.slice(startIdx + 2, endIdx);
        // 計算到目前為止已移除的 ** 符號數量
        const removedBefore = (searchText.slice(0, startIdx).match(/\*\*/g) || []).length;
        const plainStart = startIdx - removedBefore * 2;
        inlineBolds.push({ start: plainStart, end: plainStart + boldText.length });
        searchOffset = endIdx + 2;
      }
      // 移除所有 ** 符號得到純文字
      plainText = text.replace(/\*\*(.*?)\*\*/g, '$1').replace(/\*(.*?)\*/g, '$1');
      // 移除行內 code backtick
      plainText = plainText.replace(/`([^`]+)`/g, '$1');
      lines.push({ text: plainText, style, startOffset: offset, inlineBolds, imageUrl });
      offset += plainText.length + 1; // +1 for \n
    }
    const plainText = lines.map(l => l.text).join('\n');
    return { plainText, lines };
  }

  // ── 螢光筆子元件（inline） ──
  function NoteHighlightedContent({ content, noteHighlights, onAddH }: { content: string; noteHighlights: NoteHighlight[]; onAddH: (h: NoteHighlight) => void }) {
    const containerRef = useRef<HTMLDivElement>(null);
    const [toolbar, setToolbar] = useState<{ x: number; y: number; selectedText: string; startOffset: number; endOffset: number } | null>(null);
    // iPad 點擊整行標記：記錄觸控開始位置，避免滾動誤觸
    const isTouchDevice = useIsTouchDevice();
    const touchStartRef = useRef<{ x: number; y: number } | null>(null);
    const toolbarRef = useRef<HTMLDivElement>(null);
    const [annotationInput, setAnnotationInput] = useState("");
    const [showAnnotation, setShowAnnotation] = useState(false);
    const [activeAnnotation, setActiveAnnotation] = useState<NoteHighlight | null>(null);
    const [boldToggle, setBoldToggle] = useState(false);
    // 用於追蹤最近一次 selectionchange 的處理狀態，避免重複觸發
    const selectionHandledRef = useRef(false);

    // 從 DOM 節點往上找到帶有 data-line-start 屬性的行容器，取得行的起始 offset
    const getLineStartOffset = (node: Node): number => {
      let el: Node | null = node;
      while (el && el !== containerRef.current) {
        if (el instanceof HTMLElement && el.dataset.lineStart !== undefined) {
          return parseInt(el.dataset.lineStart, 10);
        }
        el = el.parentNode;
      }
      return 0;
    };

    // iPad/Apple Pencil 精確框選：監聽 selectionchange 事件
    // 這比 onTouchEnd 更可靠，因為 iOS 的 selection 在 touchend 後可能還沒穩定
    useEffect(() => {
      if (!isTouchDevice) return;
      let debounceTimer: ReturnType<typeof setTimeout> | null = null;
      const handleSelectionChange = () => {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          const sel = window.getSelection();
          if (!sel || sel.isCollapsed || !containerRef.current) return;
          const selText = sel.toString();
          if (!selText.trim()) return;
          // 確認選取範圍在我們的容器內
          const range = sel.getRangeAt(0);
          if (!containerRef.current.contains(range.commonAncestorContainer)) return;
          // 計算 start offset
          const startLineOffset = getLineStartOffset(range.startContainer);
          const startPreRange = range.cloneRange();
          let startLineEl: HTMLElement | null = range.startContainer instanceof HTMLElement ? range.startContainer : range.startContainer.parentElement;
          while (startLineEl && startLineEl !== containerRef.current && !startLineEl.dataset.lineStart) {
            startLineEl = startLineEl.parentElement;
          }
          let startOff: number;
          if (startLineEl && startLineEl.dataset.lineStart !== undefined) {
            startPreRange.selectNodeContents(startLineEl);
            startPreRange.setEnd(range.startContainer, range.startOffset);
            startOff = startLineOffset + startPreRange.toString().length;
          } else {
            const preRange = range.cloneRange();
            preRange.selectNodeContents(containerRef.current);
            preRange.setEnd(range.startContainer, range.startOffset);
            startOff = preRange.toString().length;
          }
          const endOff = startOff + selText.length;
          if (endOff <= startOff) return;
          const rect = range.getBoundingClientRect();
          if (rect.width === 0 && rect.height === 0) return; // 選取範圍無效
          const toolbarX = Math.min(Math.max(rect.left + rect.width / 2 - 120, 8), window.innerWidth - 260);
          const toolbarY = Math.min(rect.bottom + 8, window.innerHeight - 120);
          selectionHandledRef.current = true;
          setToolbar({ x: toolbarX, y: toolbarY, selectedText: selText, startOffset: startOff, endOffset: endOff });
          setAnnotationInput(""); setShowAnnotation(false);
        }, 100); // 100ms debounce 等 iOS selection 穩定
      };
      document.addEventListener('selectionchange', handleSelectionChange);
      return () => {
        document.removeEventListener('selectionchange', handleSelectionChange);
        if (debounceTimer) clearTimeout(debounceTimer);
      };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isTouchDevice]);

    const handleMouseUp = useCallback(() => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !containerRef.current) return;
      const range = sel.getRangeAt(0);
      const selText = range.toString();
      if (!selText.trim()) return;

      // 計算 start offset：找到選取起點所在的行，加上行內的字元偏移
      // 用 preRange 計算從行首到選取起點的字元數
      const startLineOffset = getLineStartOffset(range.startContainer);
      const startPreRange = range.cloneRange();
      // 找到選取起點所在的行元素
      let startLineEl: HTMLElement | null = range.startContainer instanceof HTMLElement ? range.startContainer : range.startContainer.parentElement;
      while (startLineEl && startLineEl !== containerRef.current && !startLineEl.dataset.lineStart) {
        startLineEl = startLineEl.parentElement;
      }
      let start: number;
      if (startLineEl && startLineEl.dataset.lineStart !== undefined) {
        startPreRange.selectNodeContents(startLineEl);
        startPreRange.setEnd(range.startContainer, range.startOffset);
        start = startLineOffset + startPreRange.toString().length;
      } else {
        // fallback：用整個 container 的 preRange
        const preRange = range.cloneRange();
        preRange.selectNodeContents(containerRef.current);
        preRange.setEnd(range.startContainer, range.startOffset);
        start = preRange.toString().length;
      }
      const end = start + selText.length;
      if (end <= start) return;
      const rect = range.getBoundingClientRect();
      const toolbarX = Math.min(Math.max(rect.left + rect.width / 2 - 120, 8), window.innerWidth - 260);
      const toolbarY = rect.bottom + 8;
      setToolbar({ x: toolbarX, y: toolbarY, selectedText: selText, startOffset: start, endOffset: end });
      setAnnotationInput(""); setShowAnnotation(false);
    }, []);

    const applyMark = (markType: MarkType, color: string) => {
      if (!toolbar) return;
      const h: NoteHighlight = { id: Date.now().toString(), start: toolbar.startOffset, end: toolbar.endOffset, color, markType, bold: boldToggle || undefined, text: toolbar.selectedText, annotation: annotationInput.trim() || undefined };
      onAddH(h); setToolbar(null); setBoldToggle(false); window.getSelection()?.removeAllRanges();
    };

    // 解析 Markdown，純文字用於 offset 計算
    const parsed = parseMarkdownToLines(content);
    const plainText = parsed.plainText;

    // 在純文字中渲染一段文字，套用螢光筆樣式
    const renderTextSegment = (text: string, globalStart: number, keyPrefix: string): React.JSX.Element[] => {
      if (!noteHighlights.length) return [<span key={keyPrefix}>{text}</span>];
      const sorted = [...noteHighlights].sort((a, b) => a.start - b.start);
      const segs: React.JSX.Element[] = [];
      let cursor = globalStart;
      const globalEnd = globalStart + text.length;
      sorted.forEach((h) => {
        const s = Math.max(h.start, cursor);
        const e = Math.min(h.end, globalEnd);
        if (s >= e || s >= globalEnd || e <= globalStart) return;
        if (cursor < s) segs.push(<span key={`${keyPrefix}-plain-${cursor}`}>{plainText.slice(cursor, s)}</span>);
        const mt = h.markType || "highlight";
        const co = HIGHLIGHT_COLORS_NOTE.find(c => c.value === h.color) || HIGHLIGHT_COLORS_NOTE[0];
        const ms: React.CSSProperties = { borderRadius: "2px", padding: "0 1px", cursor: h.annotation ? "pointer" : "default", fontWeight: h.bold ? "bold" : undefined, backgroundColor: "transparent", ...(mt === "highlight" ? { backgroundColor: h.color, color: co.text } : mt === "color" ? { color: h.color } : mt === "underline" ? { textDecoration: "underline", textDecorationColor: h.color, color: "inherit" } : mt === "bold" ? { fontWeight: "bold", color: "inherit" } : mt === "annotation" ? { borderBottom: "2px dotted #60a5fa", color: "inherit" } : { fontWeight: "bold", color: "inherit" }) };
        segs.push(<span key={`${keyPrefix}-h-${h.id}`} style={{ position: "relative", display: "inline" }}><mark style={ms} onClick={() => { if (!h.annotation) return; setActiveAnnotation(activeAnnotation?.id === h.id ? null : h); }}>{plainText.slice(s, e)}{h.annotation && <MessageSquare style={{ display: "inline", width: 12, height: 12, marginLeft: 2, verticalAlign: "middle", opacity: 0.7 }} />}</mark>{activeAnnotation?.id === h.id && <span style={{ position: "absolute", left: 0, top: "100%", zIndex: 50, background: "#1d4ed8", color: "#ffffff", borderRadius: 8, padding: "7px 12px", fontSize: 12, fontWeight: 600, maxWidth: 260, whiteSpace: "pre-wrap", boxShadow: "0 4px 16px rgba(29,78,216,0.5)", border: "2px solid #3b82f6", marginTop: 6 }}>💬 {h.annotation}</span>}</span>);
        cursor = e;
      });
      if (cursor < globalEnd) segs.push(<span key={`${keyPrefix}-tail`}>{plainText.slice(cursor, globalEnd)}</span>);
      return segs;
    };

    // 套用 inline bold 樣式到文字段
    const applyInlineBolds = (text: string, inlineBolds: { start: number; end: number }[], lineStart: number, keyPrefix: string): React.JSX.Element[] => {
      if (!inlineBolds.length) return renderTextSegment(text, lineStart, keyPrefix);
      const result: React.JSX.Element[] = [];
      let pos = 0;
      inlineBolds.forEach((b, bi) => {
        if (pos < b.start) {
          const seg = renderTextSegment(text.slice(pos, b.start), lineStart + pos, `${keyPrefix}-pre${bi}`);
          result.push(...seg);
        }
        const boldSeg = renderTextSegment(text.slice(b.start, b.end), lineStart + b.start, `${keyPrefix}-bold${bi}`);
        result.push(<strong key={`${keyPrefix}-bw${bi}`} style={{ fontWeight: 700 }}>{boldSeg}</strong>);
        pos = b.end;
      });
      if (pos < text.length) {
        const seg = renderTextSegment(text.slice(pos), lineStart + pos, `${keyPrefix}-post`);
        result.push(...seg);
      }
      return result;
    };

    // iPad：點擊整行觸發標記工具列
    const handleLineTap = useCallback((e: React.TouchEvent, text: string, startOffset: number) => {
      if (!text.trim()) return;
      // 確認是點擊而非滾動（移動距離 < 8px）
      const touch = e.changedTouches[0];
      const start = touchStartRef.current;
      if (!start) return;
      const dx = Math.abs(touch.clientX - start.x);
      const dy = Math.abs(touch.clientY - start.y);
      if (dx > 8 || dy > 8) return; // 滾動，忽略
      // 如果有精確框選（Apple Pencil 或手指框選），不觸發整行標記
      // 注意：不要呼叫 stopPropagation，讓事件繼續冒泡到 containerRef 的 onTouchEnd（精確框選處理）
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
        // 有精確框選：阻止預設行為（防止 iOS 原生選取選單出現），不觸發整行標記，不阻止冒泡
        e.preventDefault();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const endOffset = startOffset + text.length;
      // 計算工具列位置（行的下方）
      const target = e.currentTarget as HTMLElement;
      const rect = target.getBoundingClientRect();
      const toolbarX = Math.min(Math.max(rect.left, 8), window.innerWidth - 260);
      const toolbarY = Math.min(rect.bottom + 8, window.innerHeight - 120);
      setToolbar({ x: toolbarX, y: toolbarY, selectedText: text, startOffset, endOffset });
      setAnnotationInput(""); setShowAnnotation(false);
    }, []);

    const renderSegments = () => {
      const touchProps = isTouchDevice ? {
        onTouchStart: (e: React.TouchEvent) => {
          const t = e.touches[0];
          touchStartRef.current = { x: t.clientX, y: t.clientY };
        },
      } : {};
      return (
        <div style={{ lineHeight: 1.9 }}>
          {parsed.lines.map((line, li) => {
            const { text, style, startOffset, inlineBolds, imageUrl } = line as typeof line & { imageUrl?: string };
            const children = applyInlineBolds(text, inlineBolds, startOffset, `l${li}`);
            const tapHandler = isTouchDevice && text.trim() ? { onTouchEnd: (e: React.TouchEvent) => handleLineTap(e, text, startOffset) } : {};
            // data-line-start 用於精確計算 offset
            if (style === 'image' && imageUrl) return <div key={li} style={{ margin: '8px 0', borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border)' }}><img src={imageUrl} alt="截圖" style={{ width: '100%', maxHeight: 240, objectFit: 'contain', display: 'block' }} /></div>;
            if (style === 'h1') return <h2 key={li} data-line-start={startOffset} {...touchProps} {...tapHandler} style={{ fontSize: 16, fontWeight: 700, marginTop: 14, marginBottom: 4, color: 'var(--foreground)', borderBottom: '2px solid var(--border)', paddingBottom: 4 }}>{children}</h2>;
            if (style === 'h2') return <h3 key={li} data-line-start={startOffset} {...touchProps} {...tapHandler} style={{ fontSize: 15, fontWeight: 700, marginTop: 12, marginBottom: 3, color: 'var(--foreground)' }}>{children}</h3>;
            if (style === 'h3') return <h4 key={li} data-line-start={startOffset} {...touchProps} {...tapHandler} style={{ fontSize: 14, fontWeight: 600, marginTop: 10, marginBottom: 2, color: 'hsl(var(--primary))' }}>{children}</h4>;
            if (style === 'list') {
              // 若文字本身已以 • 開頭（parseMarkdownToLines 已加），不再重複加前綴
              const hasBullet = text.startsWith('• ');
              return <div key={li} data-line-start={startOffset} {...touchProps} {...tapHandler} style={{ paddingLeft: hasBullet ? 4 : 12, marginBottom: 2, display: 'flex', alignItems: 'flex-start', gap: 4, cursor: isTouchDevice ? 'pointer' : 'text', width: '100%' }}>
                {!hasBullet && <span style={{ flexShrink: 0, color: 'hsl(var(--primary))' }}>•</span>}
                <span style={{ flex: 1, minWidth: 0 }}>{children}</span>
              </div>;
            }
            if (!text.trim()) return <div key={li} data-line-start={startOffset} style={{ height: 8 }} />; // 空行
            return <p key={li} data-line-start={startOffset} {...touchProps} {...tapHandler} style={{ marginBottom: 4, cursor: isTouchDevice ? 'pointer' : 'text' }}>{children}</p>;
          })}
        </div>
      );
    };

    return (
      <div style={{ position: "relative" }}>
        {toolbar && (
          <div ref={toolbarRef} style={{ position: "fixed", left: toolbar.x, top: toolbar.y, zIndex: 9999, background: "#1e293b", borderRadius: 10, padding: "8px 10px", boxShadow: "0 4px 20px rgba(0,0,0,0.4)", minWidth: 240 }}>
            <div style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap", marginBottom: showAnnotation ? 8 : 0 }}>
              <span style={{ color: "#94a3b8", fontSize: 10, minWidth: 28 }}>螢光筆</span>
              {HIGHLIGHT_COLORS_NOTE.map((c) => (<button key={c.value} onClick={() => applyMark("highlight", c.value)} style={{ width: 18, height: 18, borderRadius: "50%", background: c.value, border: "2px solid rgba(255,255,255,0.3)", cursor: "pointer", flexShrink: 0 }} title={`螢光筆—${c.label}`} />))}
              <span style={{ width: 1, height: 16, background: "#475569", margin: "0 2px" }} />
              <span style={{ color: "#94a3b8", fontSize: 10, minWidth: 28 }}>變色</span>
              {TEXT_COLORS_NOTE.map((c) => (<button key={c.value} onClick={() => applyMark("color", c.value)} style={{ width: 18, height: 18, borderRadius: "50%", background: c.value, border: "2px solid rgba(255,255,255,0.3)", cursor: "pointer", flexShrink: 0 }} title={`文字變色—${c.label}`} />))}
              <span style={{ width: 1, height: 16, background: "#475569", margin: "0 2px" }} />
              <button onClick={() => applyMark("underline", "#60a5fa")} style={{ color: "#94a3b8", background: "none", border: "1px solid #475569", borderRadius: 4, cursor: "pointer", fontSize: 12, padding: "1px 6px", textDecoration: "underline", fontWeight: 600 }} title="底線">U</button>
              <button onClick={() => { if (boldToggle) { applyMark("bold", "inherit"); } else { setBoldToggle(true); } }} style={{ color: boldToggle ? "#f8fafc" : "#94a3b8", background: boldToggle ? "#3b82f6" : "none", border: "1px solid " + (boldToggle ? "#3b82f6" : "#475569"), borderRadius: 4, cursor: "pointer", fontSize: 12, padding: "1px 6px", fontWeight: 700 }} title={boldToggle ? "點擊套用加粗" : "加粗（點兩下套用）"}>B</button>
              <span style={{ width: 1, height: 16, background: "#475569", margin: "0 2px" }} />
              <button onClick={() => setShowAnnotation(!showAnnotation)} style={{ color: showAnnotation ? "#60a5fa" : "#94a3b8", background: "none", border: "none", cursor: "pointer", display: "flex", alignItems: "center", gap: 2 }} title="加旁注"><MessageSquare size={13} /><span style={{ fontSize: 10 }}>旁注</span></button>
              <button onClick={() => setToolbar(null)} style={{ marginLeft: "auto", color: "#94a3b8", background: "none", border: "none", cursor: "pointer" }}><X size={14} /></button>
            </div>
            {showAnnotation && (
              <div style={{ display: "flex", gap: 6 }}>
                <input autoFocus value={annotationInput} onChange={(e) => setAnnotationInput(e.target.value)} placeholder="輸入補充說明..." style={{ flex: 1, background: "#334155", border: "1px solid #475569", borderRadius: 6, padding: "4px 8px", color: "#f1f5f9", fontSize: 12 }} onKeyDown={(e) => { if (e.key === "Enter") applyMark("annotation", ""); if (e.key === "Escape") setToolbar(null); }} />
                <button onClick={() => applyMark("annotation", "")} style={{ background: "#3b82f6", color: "white", border: "none", borderRadius: 6, padding: "4px 10px", cursor: "pointer", fontSize: 12 }}>確認</button>
              </div>
            )}
          </div>
        )}
        <div ref={containerRef} onMouseUp={handleMouseUp} onClick={(e) => { if ((e.target as HTMLElement).tagName !== "MARK") setActiveAnnotation(null); }} style={{ lineHeight: 1.8, userSelect: "text", WebkitUserSelect: "text", cursor: "text" }}>
          {renderSegments()}
        </div>
      </div>
    );
  }

  return (
    <>
    <div className="flex h-full min-h-[500px]">
      {/* ── 左側 ── */}
      {sidebarCollapsed ? (
        <div className="w-8 flex-shrink-0 border-r border-border flex flex-col items-center py-2 bg-card gap-2">
          <button onClick={() => setSidebarCollapsed(false)} className="p-1 rounded hover:bg-muted text-muted-foreground" title="展開側欄">
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      ) : (
      <div className="w-72 flex-shrink-0 border-r border-border flex flex-col bg-card">
        {/* 頂部：批次管理 */}
        <div className="px-3 py-2 border-b border-border flex items-center gap-2">
          <NotebookPen className="w-4 h-4 text-primary" />
          <span className="text-sm font-medium flex-1">智能筆記</span>
          <Badge variant="secondary" className="text-xs">{totalCountData?.count ?? notes.length}</Badge>
          <button onClick={() => setSidebarCollapsed(true)} className="p-1 rounded hover:bg-muted text-muted-foreground" title="收合側欄">
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          {!selectMode ? (
            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setSelectMode(true)}><CheckSquare className="w-3.5 h-3.5" /></Button>
          ) : (
            <div className="flex items-center gap-1">
              <span className="text-xs text-muted-foreground">{selectedIds.size}</span>
              <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={selectAll}>全選</Button>
              <Button size="sm" variant="destructive" className="h-7 px-2 text-xs" disabled={selectedIds.size === 0 || batchDeleteMutation.isPending} onClick={() => { if (confirm(`確定刪除 ${selectedIds.size} 則？`)) batchDeleteMutation.mutate({ ids: Array.from(selectedIds) }); }}><Trash2 className="w-3 h-3" /></Button>
              <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => { setSelectMode(false); clearSelect(); }}><X className="w-3.5 h-3.5" /></Button>
            </div>
          )}
        </div>
        {/* 搜尋 */}
        <div className="p-2 border-b border-border">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <Input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") setKeyword(searchInput); }} placeholder="搜尋標題、問題..." className="pl-8 text-xs h-8" />
            {keyword && <button onClick={() => { setKeyword(""); setSearchInput(""); }} className="absolute right-2 top-1/2 -translate-y-1/2"><X className="w-3.5 h-3.5 text-muted-foreground" /></button>}
          </div>
        </div>

        {/* 資料夾 */}
        <div className="px-2 py-1.5 border-b border-border">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-muted-foreground font-medium">資料夾</span>
          </div>
          <button onClick={() => { setActiveFolder(undefined); setActiveAiNoteKind('all'); setShowVideoSavedQA(false); }} className={`w-full flex items-center gap-1.5 px-1.5 py-1 rounded text-xs transition-colors ${activeFolder === undefined && !showVideoSavedQA ? "bg-primary/10 text-primary font-medium" : "hover:bg-muted text-muted-foreground"}`}><Bookmark className="w-3 h-3" />全部<span className="ml-auto">{totalCountData?.count ?? 0}</span></button>

          {(() => {
            // Tab key -> 資料夾名稱對應
            const TAB_TO_FOLDER: Record<string, string> = {
              chat: '智能問答', classroom: '智能課堂', lessonpoints: '智能知識',
              chapters: '智能書本', lecture: '智能影音', practice: '智能練題', solve: '智能題庫',
            };
            const SYSTEM_FOLDER_ORDER = ['智能問答', '智能課堂', '智能知識', '智能書本', '智能影音', '智能練題', '智能題庫'];
            const allFolders = [...new Set(folderRows.filter(r => r.folderName !== null).map(r => r.folderName as string))];
            // 只顯示系統資料夾，且對應 Tab 開關為開啟的才顯示（不管有沒有筆記都要顯示）
            const visibleSystemFolders = SYSTEM_FOLDER_ORDER.filter(f => {
              const tabKey = Object.entries(TAB_TO_FOLDER).find(([, v]) => v === f)?.[0];
              if (!tabKey) return true; // 非 Tab 對應的資料夾一律顯示
              return (isTabVisible ?? (() => true))(tabKey);
            });
            return [...visibleSystemFolders, ...allFolders.filter(f => !visibleSystemFolders.includes(f))];
          })().map(folder => {
            const folderCount = folder === '智能影音'
              ? (videoSavedQAList as any[]).length
              : folderRows.filter(r => r.folderName === folder).reduce((s, r) => s + Number(r.count), 0);
            const aiNotesInFolder = notes.filter(n => (n as { folderName?: string | null }).folderName === 'AI 筆記');
            const aiComparisonCount = aiNotesInFolder.filter(n => isAiComparisonNote(n)).length;
            const aiAnswerCount = Math.max(aiNotesInFolder.length - aiComparisonCount, 0);
            return (
            <div key={folder} className="group relative">
              {folder === '智能影音' ? (
                <button onClick={() => { setShowVideoSavedQA(true); setActiveFolder(undefined); setSelectedId(null); }} className={`w-full flex items-center gap-1.5 px-1.5 py-1 rounded text-xs transition-colors ${showVideoSavedQA ? "bg-blue-500/10 text-blue-600 font-medium" : "hover:bg-muted text-muted-foreground"}`}>
                  <Video className="w-3 h-3 flex-shrink-0" /><span className="truncate">{folder}</span><span className="ml-auto mr-4">{folderCount}</span>
                </button>
              ) : (
                <button onClick={() => { setActiveFolder(folder); setActiveAiNoteKind('all'); setSelectedId(null); setShowVideoSavedQA(false); }} className={`w-full flex items-center gap-1.5 px-1.5 py-1 rounded text-xs transition-colors ${activeFolder === folder && !showVideoSavedQA ? "bg-primary/10 text-primary font-medium" : "hover:bg-muted text-muted-foreground"}`}>
                  {activeFolder === folder && !showVideoSavedQA ? <FolderOpen className="w-3 h-3 flex-shrink-0" /> : <Folder className="w-3 h-3 flex-shrink-0" />}
                  <span className="truncate">{folder}</span>
                  <span className="ml-auto mr-4">{folderCount}</span>
                </button>
              )}
              {folder === 'AI 筆記' && activeFolder === 'AI 筆記' && !showVideoSavedQA && (
                <div className="ml-4 mt-1 space-y-0.5 border-l border-border pl-2">
                  <button onClick={() => { setActiveAiNoteKind('answer'); setSelectedId(null); }} className={`w-full flex items-center gap-1.5 px-1.5 py-1 rounded text-xs transition-colors ${activeAiNoteKind === 'answer' ? "bg-amber-500/10 text-amber-600 font-medium" : "hover:bg-muted text-muted-foreground"}`}>
                    <MessageSquare className="w-3 h-3 flex-shrink-0" />
                    <span className="truncate">AI 回答</span>
                    <span className="ml-auto mr-4">{aiAnswerCount}</span>
                  </button>
                  <button onClick={() => { setActiveAiNoteKind('comparison'); setSelectedId(null); }} className={`w-full flex items-center gap-1.5 px-1.5 py-1 rounded text-xs transition-colors ${activeAiNoteKind === 'comparison' ? "bg-amber-500/10 text-amber-600 font-medium" : "hover:bg-muted text-muted-foreground"}`}>
                    <Brain className="w-3 h-3 flex-shrink-0" />
                    <span className="truncate">比較分析</span>
                    <span className="ml-auto mr-4">{aiComparisonCount}</span>
                  </button>
                </div>
              )}
              {/* 資料夾刪除按鈕（hover 時顯示） */}
              {folderCount > 0 && (
                <button
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity p-0.5 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                  title={`刪除「${folder}」的全部筆記`}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (confirm(`確定要刪除「${folder}」的全部 ${folderCount} 則筆記？此操作不可復原。`)) {
                      if (folder === '智能影音') {
                        deleteAllVideoQAMutation.mutate();
                      } else {
                        deleteAllMutation.mutate({ folderName: folder });
                      }
                    }
                  }}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
            );
          })}

        </div>
        {/* 筆記列表（智能影音模式時隱藏） */}
        <div className="flex-1 overflow-y-auto" style={{ display: showVideoSavedQA ? 'none' : undefined }}>
          {isLoading ? (<div className="p-4 text-center text-sm text-muted-foreground">載入中...</div>) : displayedNotes.length === 0 ? (
            <div className="p-6 text-center">
              <Bookmark className="w-8 h-8 text-muted-foreground/30 mx-auto mb-2" />
              <p className="text-xs text-muted-foreground">{keyword ? "找不到符合的筆記" : "還沒有收藏的筆記"}</p>
            </div>
          ) : activeFolder === 'AI 筆記' ? (
            <div className="py-1">
              {aiNoteGroups.map(({ date, items }) => (
                <details key={date} open>
                  <summary className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-foreground cursor-pointer hover:bg-muted/50 list-none">
                    <Folder className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
                    <span className="truncate">{date}</span>
                    <span className="ml-auto text-muted-foreground">{items.length}</span>
                    <ChevronDown className="w-3 h-3 text-muted-foreground" />
                  </summary>
                  <div className="ml-3 border-l border-border">
                    {items.map((note) => (
                      <div key={note.id} className={`flex items-start gap-1.5 px-2 py-1.5 hover:bg-muted/50 transition-colors cursor-pointer ${selectedId === note.id && !selectMode ? "bg-primary/5 border-l-2 border-l-primary" : ""} ${selectedIds.has(note.id) ? "bg-blue-500/10" : ""}`} onClick={() => { if (selectMode) toggleSelect(note.id); else handleSelectNote(note.id); }}>
                        {selectMode && <div className="mt-0.5 flex-shrink-0">{selectedIds.has(note.id) ? <CheckSquare className="w-3.5 h-3.5 text-primary" /> : <Square className="w-3.5 h-3.5 text-muted-foreground" />}</div>}
                        {isAiComparisonNote(note) ? <Sparkles className="w-3.5 h-3.5 mt-0.5 text-orange-500 flex-shrink-0" /> : <Bot className="w-3.5 h-3.5 mt-0.5 text-blue-500 flex-shrink-0" />}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium truncate">{getAiNoteLabel(note)}</p>
                          <p className="text-[10px] text-muted-foreground truncate">{note.title || note.question || ''}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </details>
              ))}
            </div>
          ) : displayedNotes.map((note) => (
            <div key={note.id} className={`flex items-start gap-2 px-2.5 py-2.5 border-b border-border hover:bg-muted/50 transition-colors cursor-pointer ${selectedId === note.id && !selectMode ? "bg-primary/5 border-l-2 border-l-primary" : ""} ${selectedIds.has(note.id) ? "bg-blue-500/10" : ""}`} onClick={() => { if (selectMode) toggleSelect(note.id); else handleSelectNote(note.id); }}>
              {selectMode && <div className="mt-0.5 flex-shrink-0">{selectedIds.has(note.id) ? <CheckSquare className="w-4 h-4 text-primary" /> : <Square className="w-4 h-4 text-muted-foreground" />}</div>}
              <Bookmark className={`w-3.5 h-3.5 mt-0.5 flex-shrink-0 ${selectedId === note.id ? "text-primary fill-primary/20" : "text-amber-500"}`} />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium truncate">{note.title || "（無標題）"}</p>
                <div className="flex items-center gap-1 flex-wrap mt-0.5">
                  {note.subjectName && <span className="text-xs text-primary/70">{note.subjectName}</span>}
                  {(note as { folderName?: string | null }).folderName && <span className="flex items-center gap-0.5 text-xs text-amber-600 dark:text-amber-400"><Folder className="w-2.5 h-2.5" />{(note as { folderName?: string | null }).folderName}</span>}
                </div>
                <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                  <Calendar className="w-2.5 h-2.5 text-muted-foreground/60" />
                  <span className="text-xs text-muted-foreground/60">{new Date(note.createdAt + "Z").toLocaleString("zh-TW", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
                  {(() => {
                    const ns = (noteAskStatus as Record<number, { status: string; repliedCount: number; pendingCount: number }>)[note.id];
                    if (!ns) return null;
                    if (ns.status === 'replied') return (
                      <span className="flex items-center gap-0.5 text-xs font-medium text-green-600 dark:text-green-400 bg-green-100 dark:bg-green-900/30 px-1.5 py-0.5 rounded-full">
                        <Bell className="w-2.5 h-2.5" />老師已回覆{ns.repliedCount > 1 ? ` ${ns.repliedCount}` : ''}
                      </span>
                    );
                    return (
                      <span className="flex items-center gap-0.5 text-xs text-amber-600 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/30 px-1.5 py-0.5 rounded-full">
                        <HelpCircle className="w-2.5 h-2.5" />問老師中{ns.pendingCount > 1 ? ` ${ns.pendingCount}` : ''}
                      </span>
                    );
                  })()}
                </div>
              </div>

            </div>
          ))}
        </div>
        {/* 底部：一鍵全刪 */}
        {selectMode && displayedNotes.length > 0 && (
          <div className="p-2 border-t border-border">
            <Button size="sm" variant="outline" className="w-full text-xs text-destructive border-destructive/40 h-7" disabled={deleteAllMutation.isPending} onClick={() => { if (confirm(`確定要刪除${activeCategory ? `「${activeCategory}」分類下的` : "全部"}${displayedNotes.length} 則筆記嗎？`)) deleteAllMutation.mutate({ subjectName: activeCategory || undefined }); }}><AlertTriangle className="w-3 h-3 mr-1" />一鍵全刪</Button>
          </div>
        )}
      </div>
      )}
      {/* ── 右側詳情 ── */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {showVideoSavedQA ? (
          <div className="flex-1 overflow-y-auto">
            <div className="p-3 border-b border-border space-y-2">
              <div className="flex items-center gap-2">
                <Video className="w-4 h-4 text-blue-500 flex-shrink-0" />
                <span className="font-medium text-sm">函授收藏</span>
                <span className="text-xs text-muted-foreground">({(videoSavedQAList as any[]).length})</span>
                <div className="flex-1" />
                <Button variant={qaManageMode ? 'default' : 'ghost'} size="sm" className="h-6 text-xs px-2" onClick={() => { setQaManageMode(m => !m); setSelectedQAIds(new Set()); }}>
                  {qaManageMode ? '完成' : '管理'}
                </Button>
              </div>
              <div className="relative">
                <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                <Input value={qaSearchQuery} onChange={e => setQaSearchQuery(e.target.value)} placeholder="搜尋問題、回答、單元..." className="h-7 pl-7 text-xs" />
              </div>
            </div>
            {videoQALoading ? (
              <div className="p-8 text-center text-sm text-muted-foreground">載入中...</div>
            ) : (videoSavedQAList as any[]).length === 0 ? (
              <div className="p-8 text-center">
                <Video className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
                <p className="text-muted-foreground text-sm">尚未收藏任何函授問答</p>
                <p className="text-xs text-muted-foreground mt-1">在影片播放時截圖發問即可收藏</p>
              </div>
            ) : (
              <div className="flex flex-col h-full">
              {qaManageMode && (
                <div className="p-2 border-b border-border flex items-center gap-2 bg-muted/30">
                  <Button variant="ghost" size="sm" className="h-6 text-xs px-2" onClick={() => {
                    const filtered = (videoSavedQAList as any[]).filter((qa: any) => !qaSearchQuery || qa.questionText?.includes(qaSearchQuery) || qa.aiAnswer?.includes(qaSearchQuery) || qa.unitTitle?.includes(qaSearchQuery));
                    if (selectedQAIds.size === filtered.length) {
                      setSelectedQAIds(new Set());
                    } else {
                      setSelectedQAIds(new Set(filtered.map((qa: any) => qa.id)));
                    }
                  }}>
                    {selectedQAIds.size > 0 ? '取消全選' : '全選'}
                  </Button>
                  <span className="text-xs text-muted-foreground flex-1">{selectedQAIds.size > 0 ? `已選 ${selectedQAIds.size} 則` : '請勾選要刪除的項目'}</span>
                  <Button variant="destructive" size="sm" className="h-6 text-xs px-2" disabled={selectedQAIds.size === 0 || batchDeleteVideoQAMutation.isPending} onClick={() => {
                    if (confirm(`確定刪除選取的 ${selectedQAIds.size} 則收藏？`)) {
                      Array.from(selectedQAIds).forEach(id => batchDeleteVideoQAMutation.mutate({ id }));
                    }
                  }}>刪除選取</Button>
                </div>
              )}
              <div className="divide-y divide-border overflow-y-auto flex-1">
                {((videoSavedQAList as any[]).filter((qa: any) => !qaSearchQuery || qa.questionText?.includes(qaSearchQuery) || qa.aiAnswer?.includes(qaSearchQuery) || qa.unitTitle?.includes(qaSearchQuery))).map((qa: any) => {
                  const isExpanded = expandedQAIds.has(qa.id);
                  const highlights = qaHighlights[qa.id] || [];
                  const followUps = qaFollowUps[qa.id] || [];
                  const noteText = qaNotes[qa.id] ?? (qa.notes || '');
                  const isEditingNote = qaNotesEditing[qa.id] || false;
                  const isFollowLoading = qaFollowLoading[qa.id] || false;
                  const extraImages: string[] = qa.extraImages ? JSON.parse(qa.extraImages) : [];
                  return (
                  <div key={qa.id} className={`p-4 space-y-3 ${qaManageMode && selectedQAIds.has(qa.id) ? 'bg-primary/5' : ''}`}
                    onClick={qaManageMode ? () => setSelectedQAIds(prev => { const next = new Set(prev); next.has(qa.id) ? next.delete(qa.id) : next.add(qa.id); return next; }) : undefined}
                    style={qaManageMode ? { cursor: 'pointer' } : undefined}>
                    {/* 影片資訊列 */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        {qaManageMode && (
                          <input type="checkbox" className="w-4 h-4 flex-shrink-0 accent-primary" checked={selectedQAIds.has(qa.id)}
                            onChange={() => setSelectedQAIds(prev => { const next = new Set(prev); next.has(qa.id) ? next.delete(qa.id) : next.add(qa.id); return next; })}
                            onClick={e => e.stopPropagation()} />
                        )}
                        {!qaManageMode && (
                          <button
                            className="text-xs bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 px-2 py-0.5 rounded-full font-medium flex-shrink-0 hover:bg-blue-200 dark:hover:bg-blue-800/50 transition-colors cursor-pointer"
                            title="點擊跳轉到函授影片此時間點"
                            onClick={() => { if (qa.unitId && onSwitchToLecture) onSwitchToLecture(qa.unitId, qa.videoTimeSec); }}
                          >▶ {formatVideoTime(qa.videoTimeSec)}</button>
                        )}
                        {qaManageMode && (
                          <span className="text-xs bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 px-2 py-0.5 rounded-full font-medium flex-shrink-0">
                            ▶ {formatVideoTime(qa.videoTimeSec)}
                          </span>
                        )}
                        {qa.unitTitle && <span className="text-xs text-muted-foreground truncate">{qa.unitTitle}</span>}
                      </div>
                      {!qaManageMode && (
                        <div className="flex items-center gap-1 flex-shrink-0">
                          <Button variant="ghost" size="icon" className="h-6 w-6" title="展開/收合互動功能"
                            onClick={() => setExpandedQAIds(prev => { const next = new Set(prev); isExpanded ? next.delete(qa.id) : next.add(qa.id); return next; })}>
                            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </Button>
                          <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive hover:text-destructive"
                            onClick={() => { if (confirm('確定刪除這則收藏？')) deleteVideoQAMutation.mutate({ id: qa.id }); }}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      )}
                    </div>
                    {/* 展開內容：截圖、問題、AI回答、互動功能 */}
                    {isExpanded && (
                      <div className="space-y-3">
                    {/* 截圖 */}
                    {qa.screenshotUrl && (
                      <div className="rounded-lg overflow-hidden border border-border">
                        <img src={qa.screenshotUrl} alt="影片截圖" className="w-full object-contain max-h-48" />
                      </div>
                    )}
                    {/* 問題 */}
                    <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
                      <p className="text-xs font-medium text-primary mb-1">發問</p>
                      <p className="text-sm">{qa.questionText}</p>
                    </div>
                    {/* AI 回答（支援螢光筆） */}
                    <div className="bg-card border border-border rounded-lg p-3">
                      <p className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1"><Brain className="w-3.5 h-3.5" />AI 回答 <span className="text-xs text-blue-400 ml-1">(選取文字可加螢光筆)</span></p>
                      <div className="prose prose-sm max-w-none dark:prose-invert text-sm leading-relaxed">
                        <NoteHighlightedContent content={qa.aiAnswer} noteHighlights={highlights} onAddH={(h) => handleQaHighlight(qa.id, h)} />
                      </div>
                    </div>
                        {/* 互動功能區塊 */}
                      <div className="space-y-3 pt-1 border-t border-dashed border-border">
                        {/* 追問記錄 */}
                        {followUps.length > 0 && (
                          <div className="space-y-2">
                            {followUps.map((fq, fi) => (
                              <div key={fi} className="space-y-1.5">
                                <div className="bg-primary/5 border border-primary/20 rounded-lg p-2.5">
                                  <p className="text-xs font-medium text-primary mb-0.5">追問 {fi + 1}</p>
                                  <p className="text-sm">{fq.question}</p>
                                </div>
                                <div className="bg-card border border-border rounded-lg p-2.5">
                                  <p className="text-xs font-medium text-muted-foreground mb-1 flex items-center gap-1"><Brain className="w-3 h-3" />AI 回答</p>
                                  <div className="text-sm prose prose-sm max-w-none dark:prose-invert">
                                    <Streamdown>{fq.answer}</Streamdown>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                        {/* 繼續追問 AI */}
                        <div className="border border-dashed border-border rounded-lg p-3">
                          <p className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1"><MessageSquare className="w-3.5 h-3.5" />繼續追問 AI</p>
                          <div className="flex gap-2">
                            <Input
                              value={qaFollowInput[qa.id] || ''}
                              onChange={(e) => setQaFollowInput(prev => ({ ...prev, [qa.id]: e.target.value }))}
                              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleQaFollowUp(qa.id); } }}
                              placeholder="輸入追問內容..."
                              className="text-sm h-8"
                              disabled={isFollowLoading}
                            />
                            <Button size="sm" className="h-8 px-3" disabled={isFollowLoading || !qaFollowInput[qa.id]?.trim()} onClick={() => handleQaFollowUp(qa.id)}>
                              {isFollowLoading ? <span className="text-xs">思考中...</span> : <Send className="w-3.5 h-3.5" />}
                            </Button>
                          </div>
                        </div>
                        {/* 補充文字 */}
                        <div className="border border-dashed border-border rounded-lg p-3">
                          <div className="flex items-center justify-between mb-2">
                            <p className="text-xs font-medium text-muted-foreground flex items-center gap-1"><Pencil className="w-3.5 h-3.5" />補充文字</p>
                            {!isEditingNote ? (
                              <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => setQaNotesEditing(prev => ({ ...prev, [qa.id]: true }))}>
                                {noteText ? '編輯' : '新增'}
                              </Button>
                            ) : (
                              <div className="flex gap-1">
                                <Button size="sm" className="h-6 px-2 text-xs" onClick={() => handleQaNoteSave(qa.id)}>儲存</Button>
                                <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={() => setQaNotesEditing(prev => ({ ...prev, [qa.id]: false }))}>取消</Button>
                              </div>
                            )}
                          </div>
                          {isEditingNote ? (
                            <textarea
                              value={noteText}
                              onChange={(e) => setQaNotes(prev => ({ ...prev, [qa.id]: e.target.value }))}
                              placeholder="輸入補充說明、心得..."
                              className="w-full text-sm bg-background border border-border rounded-md p-2 resize-none min-h-[80px] focus:outline-none focus:ring-1 focus:ring-primary"
                              autoFocus
                            />
                          ) : noteText ? (
                            <p className="text-sm text-foreground/80 whitespace-pre-wrap">{noteText}</p>
                          ) : (
                            <p className="text-xs text-muted-foreground">點擊「新增」輸入補充說明</p>
                          )}
                        </div>
                        {/* 補充圖片 */}
                        <div className="border border-dashed border-border rounded-lg p-3">
                          <p className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1"><ImageIcon className="w-3.5 h-3.5" />補充圖片</p>
                          {extraImages.length > 0 && (
                            <div className="grid grid-cols-2 gap-2 mb-2">
                              {extraImages.map((imgUrl, idx) => (
                                <div key={idx} className="relative group">
                                  <img src={imgUrl} alt={`補充圖片 ${idx + 1}`} className="w-full object-contain rounded border border-border max-h-32" />
                                  <button
                                    className="absolute top-1 right-1 bg-destructive text-destructive-foreground rounded-full w-5 h-5 text-xs opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                                    onClick={() => {
                                      const newImages = extraImages.filter((_, i) => i !== idx);
                                      updateSavedQAMutation.mutate({ id: qa.id, extraImages: JSON.stringify(newImages) });
                                    }}
                                  >×</button>
                                </div>
                              ))}
                            </div>
                          )}
                          <label className="flex items-center gap-2 cursor-pointer text-xs text-muted-foreground hover:text-foreground transition-colors">
                            <Upload className="w-3.5 h-3.5" />
                            <span>上傳圖片（截圖、筆記照片）</span>
                            <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleQaImageUpload(qa.id, f); e.target.value = ''; }} />
                          </label>
                        </div>
                      </div>
                    {/* 時間 */}
                    <p className="text-xs text-muted-foreground">{new Date(qa.createdAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}</p>
                      </div>
                    )}
                  </div>
                  );
                })}
              </div>
              </div>
            )}
          </div>
        ) : !selectedId ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center"><FileText className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" /><p className="text-muted-foreground text-sm">選擇左側筆記查看內容</p></div>
          </div>
        ) : noteLoading ? (
          <div className="flex-1 flex items-center justify-center"><div className="text-muted-foreground text-sm">載入中...</div></div>
        ) : selectedNote ? (
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {/* 標題列 */}
            <div className="flex items-start gap-3">
              <div className="flex-1">
                {editingTitle ? (
                  <div className="flex gap-2">
                    <Input value={titleInput} onChange={(e) => setTitleInput(e.target.value)} className="text-lg font-semibold" autoFocus onKeyDown={(e) => { if (e.key === "Enter") updateMutation.mutate({ id: selectedNote.id, title: titleInput }); if (e.key === "Escape") setEditingTitle(false); }} />
                    <Button size="sm" onClick={() => updateMutation.mutate({ id: selectedNote.id, title: titleInput })}><Check className="w-4 h-4" /></Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditingTitle(false)}><X className="w-4 h-4" /></Button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-semibold">{selectedNote.title || "（無標題）"}</h2>
                    <button onClick={() => { setTitleInput(selectedNote.title || ""); setEditingTitle(true); }} className="p-1 rounded hover:bg-muted text-muted-foreground"><Pencil className="w-3.5 h-3.5" /></button>
                  </div>
                )}
                <div className="flex items-center gap-3 mt-1">
                  {selectedNote.subjectName && <Badge variant="secondary" className="text-xs"><BookOpen className="w-3 h-3 mr-1" />{selectedNote.subjectName}</Badge>}
                  <span className="text-xs text-muted-foreground">{new Date(selectedNote.createdAt + "Z").toLocaleString("zh-TW", { timeZone: "Asia/Taipei" })}</span>
                </div>
              </div>
              <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive hover:bg-destructive/10" onClick={() => { if (confirm("確定要刪除這則筆記嗎？")) deleteMutation.mutate({ id: selectedNote.id }); }}><Trash2 className="w-4 h-4" /></Button>
            </div>

            {/* 原始問題 */}
            {selectedNote.question && (
              <div className="bg-primary/5 border border-primary/20 rounded-xl p-4">
                <p className="text-xs font-medium text-primary mb-1">原始問題</p>
                <p className="text-sm">{selectedNote.question}</p>
              </div>
            )}

            {/* AI 回覆內容（螢光筆區） */}
            <div className="bg-card border border-border rounded-xl p-4">
              {/* 比較分析：用 Tab 顯示各 AI 回答 + 比較分析 */}
              {isAiComparisonNote(selectedNote) && compareGroupNotes.length > 0 ? (
                <div>
                  <div className="flex items-center gap-1 border-b border-border mb-3 overflow-x-auto">
                    {compareGroupNotes.filter((n: any) => !isAiComparisonNote(n)).map((n: any, idx: number) => (
                      <button key={n.id}
                        onClick={() => setCompareDetailTab(`ai_${n.id}`)}
                        className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap border-b-2 transition-colors ${
                          compareDetailTab === `ai_${n.id}` ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'
                        }`}>
                        <span className="flex items-center gap-1"><Bot className="w-3 h-3" />{(n as any).aiSource || `AI ${idx + 1}`}</span>
                      </button>
                    ))}
                    <button
                      onClick={() => setCompareDetailTab('compare')}
                      className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap border-b-2 transition-colors ${
                        compareDetailTab === 'compare' ? 'border-orange-500 text-orange-500' : 'border-transparent text-muted-foreground hover:text-foreground'
                      }`}>
                      <span className="flex items-center gap-1"><Sparkles className="w-3 h-3" />比較分析</span>
                    </button>
                  </div>
                  {compareDetailTab === 'compare' ? (
                    <div className="prose prose-sm max-w-none dark:prose-invert text-sm leading-relaxed">
                      <NoteHighlightedContent content={selectedNote.content} noteHighlights={highlights} onAddH={handleAddHighlight} />
                    </div>
                  ) : (
                    <div className="prose prose-sm max-w-none dark:prose-invert text-sm leading-relaxed">
                      {(() => {
                        const note = compareGroupNotes.find((n: any) => `ai_${n.id}` === compareDetailTab);
                        return note ? <NoteHighlightedContent content={(note as any).content} noteHighlights={[]} onAddH={() => {}} /> : null;
                      })()}
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <div className="flex items-center justify-between cursor-pointer select-none" onClick={() => setAiContentCollapsed(v => !v)}>
                    <p className="text-xs font-medium text-muted-foreground flex items-center gap-1"><BookOpen className="w-3.5 h-3.5" />AI 回覆內容</p>
                    <div className="flex items-center gap-2" onClick={e => e.stopPropagation()}>
                      {!aiContentCollapsed && <span className="text-xs text-muted-foreground/60 flex items-center gap-1"><Highlighter className="w-3 h-3" />框選文字可標記</span>}
                      {!aiContentCollapsed && highlights.length > 0 && <button className="text-xs text-muted-foreground hover:text-destructive" onClick={() => { if (confirm("清除所有螢光筆標記？")) { setHighlights([]); updateMutation.mutate({ id: selectedNote.id, highlights: "[]" }); } }}>清除標記</button>}
                      <button onClick={e => { e.stopPropagation(); setAiContentCollapsed(v => !v); }} className="text-muted-foreground hover:text-foreground">{aiContentCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}</button>
                    </div>
                  </div>
                  {!aiContentCollapsed && (
                    <div>
                      <div className="prose prose-sm max-w-none dark:prose-invert text-sm leading-relaxed mt-3">
                        <NoteHighlightedContent content={selectedNote.content} noteHighlights={highlights} onAddH={handleAddHighlight} />
                      </div>
                      {highlights.length > 0 && (
                        <div className="mt-4 pt-3 border-t border-border">
                          <p className="text-xs font-semibold text-muted-foreground mb-2 flex items-center gap-1"><Highlighter className="w-3.5 h-3.5" />標記彙整</p>
                          <div className="space-y-1.5">
                            {highlights.map((h) => (
                              <div key={h.id} className="flex items-center gap-1.5 text-xs flex-wrap">
                                <span className="text-muted-foreground/50 flex-shrink-0">{h.markType === "color" ? "🎨" : h.markType === "underline" ? "̲A" : h.markType === "bold" ? "🇧" : "📌"}</span>
                                <span style={{ ...(h.markType === "color" ? { color: h.color, fontWeight: 600 } : h.markType === "underline" ? { textDecoration: "underline", textDecorationColor: h.color } : h.markType === "bold" ? { fontWeight: 700 } : { background: h.color, borderRadius: 3, padding: "1px 5px" }), maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{h.text.slice(0, 30) + (h.text.length > 30 ? "…" : "")}</span>
                                {h.annotation && <span className="text-muted-foreground flex items-center gap-0.5 italic"><MessageSquare className="w-3 h-3 text-blue-400 flex-shrink-0" />{h.annotation}</span>}
                                <button onClick={() => removeHighlight(h.id)} className="text-muted-foreground/50 hover:text-destructive flex-shrink-0"><X className="w-3 h-3" /></button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 個人筆記（含截圖） */}
            <div className="border border-border rounded-xl p-4">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-medium text-muted-foreground flex items-center gap-1"><NotebookPen className="w-3.5 h-3.5" />我的筆記</p>
                <div className="flex items-center gap-2">
                  <button onClick={async () => { try { const items = await navigator.clipboard.read(); let found = false; for (const item of items) { for (const type of item.types) { if (type.startsWith("image/")) { const blob = await item.getType(type); const reader = new FileReader(); reader.onload = () => uploadImageBase64(reader.result as string, type); reader.readAsDataURL(blob); found = true; break; } } if (found) break; } if (!found) toast.info("剪貼簿中沒有圖片，請先截圖再點此按鈕"); } catch { toast.info("請點擊下方筆記框，再按 Ctrl+V 貼上截圖"); } }} className="text-xs text-muted-foreground hover:text-primary flex items-center gap-1" title="貼上剪貼簿截圖">
                    <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>
                    貼上截圖
                  </button>
                  <button onClick={() => imageInputRef.current?.click()} className="text-xs text-muted-foreground hover:text-primary flex items-center gap-1" title="上傳圖片"><ImagePlus className="w-3.5 h-3.5" />上傳圖片</button>
                  <input ref={imageInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleImageUpload} />
                  <button onClick={() => setShowNoteDrawing(true)} className="text-xs text-muted-foreground hover:text-primary flex items-center gap-1" title="開啟繪圖板">
                    <NotebookPen className="w-3.5 h-3.5" />開啟繪圖板
                  </button>
                  {!editingNote && <button onClick={() => { setNoteInput(selectedNote.note || ""); setEditingNote(true); }} className="text-xs text-primary hover:underline flex items-center gap-1"><Pencil className="w-3 h-3" />{selectedNote.note ? "編輯" : "新增筆記"}</button>}
                </div>
              </div>
              {(noteImages.length > 0 || uploadingImage) && (
                <div className="flex flex-wrap gap-2 mb-3">
                  {noteImages.map((src, i) => (<div key={i} className="relative"><img src={src} alt={`截圖 ${i + 1}`} className="max-h-48 rounded-lg border border-border object-contain cursor-pointer" onClick={() => window.open(src, "_blank")} /><button onClick={() => removeNoteImage(src)} className="absolute top-1 right-1 bg-black/60 text-white rounded-full p-0.5"><X className="w-3 h-3" /></button></div>))}
                  {uploadingImage && <div className="w-24 h-24 rounded-lg border border-border flex items-center justify-center bg-muted"><span className="text-xs text-muted-foreground">上傳中...</span></div>}
                </div>
              )}
              {/* OCR 辨識結果 */}
              {ocrResult && (
                <div className="mb-3 p-3 rounded-lg border border-primary/30 bg-primary/5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-primary flex items-center gap-1.5">
                      {isOcrLoading ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />AI 辨識文字中...</> : <><Sparkles className="w-3.5 h-3.5" />AI 辨識結果</>}
                    </span>
                    <button onClick={() => setOcrResult(null)} className="text-muted-foreground hover:text-foreground"><X className="w-3.5 h-3.5" /></button>
                  </div>
                  {!isOcrLoading && ocrResult.text && (
                    <>
                      <p className="text-xs text-foreground whitespace-pre-wrap bg-background rounded p-2 border border-border max-h-32 overflow-y-auto">{ocrResult.text}</p>
                      <div className="flex gap-2 justify-end">
                        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setOcrResult(null)}>忽略</Button>
                        <Button size="sm" className="h-7 text-xs" onClick={() => {
                          const newNote = selectedNote?.note ? selectedNote.note + "\n\n" + ocrResult.text : ocrResult.text;
                          if (selectedId) updateMutation.mutate({ id: selectedId, note: newNote });
                          setOcrResult(null);
                          toast.success("辨識文字已加入筆記");
                        }}>加入筆記文字</Button>
                      </div>
                    </>
                  )}
                </div>
              )}
              {editingNote ? (
                <div className="space-y-2">
                  <Textarea value={noteInput} onChange={(e) => setNoteInput(e.target.value)} placeholder="在這裡寫下你的筆記...（也可直接 Ctrl+V 貼上截圖）" className="min-h-[100px] text-sm resize-none" autoFocus onPaste={handleImagePaste} data-note-paste="true" />
                  <div className="flex gap-2 justify-end">
                    <Button size="sm" variant="ghost" onClick={() => setEditingNote(false)}>取消</Button>
                    <Button size="sm" onClick={() => updateMutation.mutate({ id: selectedNote.id, note: noteInput })} disabled={updateMutation.isPending}>{updateMutation.isPending ? "儲存中..." : "儲存"}</Button>
                  </div>
                </div>
              ) : selectedNote.note ? (
                <p className="text-sm text-foreground whitespace-pre-wrap">{selectedNote.note}</p>
              ) : (
                <p className="text-sm text-muted-foreground/60 italic">尚未新增筆記</p>
              )}
            </div>

            {/* 老師回覆顯示區塊 */}
            {(isTabVisible ? isTabVisible('note_ask_teacher') : true) && (noteQuestions as any[]).length > 0 && (
              <div className="border-t border-border pt-4 space-y-3">
                {(noteQuestions as any[]).map((q: any) => (
                  <div key={q.id} className="rounded-xl overflow-hidden border">
                    {/* 學生問題 */}
                    <div className="bg-amber-50/70 dark:bg-amber-950/20 px-3 py-2.5">
                      <p className="text-xs font-medium text-amber-700 dark:text-amber-400 flex items-center gap-1 mb-1">
                        <HelpCircle className="w-3 h-3" />我的提問
                        <span className="ml-auto text-xs text-muted-foreground/60">{new Date(q.createdAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
                      </p>
                      <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{q.questionText}</p>
                    </div>
                    {/* 老師回覆 */}
                    {q.replyText ? (
                      <div className="bg-green-50/70 dark:bg-green-950/20 px-3 py-2.5">
                        <p className="text-xs font-medium text-green-700 dark:text-green-400 flex items-center gap-1 mb-1">
                          <Bell className="w-3 h-3" />老師回覆
                          <span className="ml-auto text-xs text-muted-foreground/60">{q.repliedAt ? new Date(q.repliedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}</span>
                        </p>
                        <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{q.replyText}</p>
                        {q.replyImageUrl && (
                          <img src={q.replyImageUrl} alt="老師回覆截圖" className="mt-2 max-w-full rounded-lg border" />
                        )}
                      </div>
                    ) : (
                      <div className="bg-muted/30 px-3 py-2 text-xs text-muted-foreground flex items-center gap-1">
                        <Loader2 className="w-3 h-3" />老師尚未回覆，請耐心等候…
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* 問老師按鈕（受 note_ask_teacher 開關控制） */}
            {(isTabVisible ? isTabVisible('note_ask_teacher') : true) && (
            <div className="border-t border-border pt-4">
              <button
                onClick={() => { setShowAskTeacherDialog(true); setAskTeacherDone(false); }}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border-2 border-dashed border-amber-400/60 bg-amber-50/50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-400 hover:bg-amber-100/60 dark:hover:bg-amber-900/30 transition-colors text-sm font-medium"
              >
                <HelpCircle className="w-4 h-4" />
                還是想問老師？
              </button>
            </div>
            )}

            {/* 問老師對話框 */}
            {showAskTeacherDialog && (
              <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/50" onClick={() => setShowAskTeacherDialog(false)}>
                <div className="bg-background rounded-2xl shadow-2xl w-full max-w-md mx-4 p-6 space-y-4" onClick={e => e.stopPropagation()}>
                  <div className="flex items-center gap-2">
                    <HelpCircle className="w-5 h-5 text-amber-500" />
                    <h3 className="text-base font-semibold">問老師</h3>
                    <button onClick={() => setShowAskTeacherDialog(false)} className="ml-auto text-muted-foreground hover:text-foreground"><X className="w-4 h-4" /></button>
                  </div>
                  {askTeacherDone ? (
                    <div className="text-center space-y-3 py-4">
                      <div className="w-12 h-12 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center mx-auto">
                        <Check className="w-6 h-6 text-green-600" />
                      </div>
                      <p className="text-sm text-foreground font-medium">謝謝同學提問！</p>
                      <p className="text-xs text-muted-foreground leading-relaxed">系統會將此問題轉交給老師，因詢問的問題眾多，老師須一一回覆，請您耐心等候。</p>
                      <button onClick={() => setShowAskTeacherDialog(false)} className="mt-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm">確認</button>
                    </div>
                  ) : (
                    <>
                      {selectedNote && (
                        <div className="bg-muted/50 rounded-lg p-3 text-xs text-muted-foreground">
                          <p className="font-medium text-foreground mb-1">📌 筆記內容（老師可看到）</p>
                          <p className="line-clamp-3">{selectedNote.content?.slice(0, 150)}{(selectedNote.content?.length ?? 0) > 150 ? '...' : ''}</p>
                        </div>
                      )}
                      <div className="space-y-2">
                        <label className="text-sm font-medium">請輸入您想問老師的問題</label>
                        <textarea
                          value={askTeacherText}
                          onChange={e => setAskTeacherText(e.target.value)}
                          placeholder="請詳細描述您的問題，讓老師能更快理解..."
                          className="w-full h-28 text-sm px-3 py-2 rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary resize-none"
                          maxLength={2000}
                        />
                        <p className="text-xs text-muted-foreground text-right">{askTeacherText.length}/2000</p>
                      </div>
                      <div className="flex gap-2 justify-end">
                        <button onClick={() => setShowAskTeacherDialog(false)} className="px-4 py-2 rounded-lg border border-border text-sm hover:bg-muted">取消</button>
                        <button
                          onClick={() => {
                            if (!askTeacherText.trim()) return;
                            askTeacherMutation.mutate({
                              noteId: selectedNote?.id,
                              noteType: 'note',
                              noteContent: selectedNote?.content?.slice(0, 500),
                              questionText: askTeacherText.trim(),
                            });
                          }}
                          disabled={!askTeacherText.trim() || askTeacherMutation.isPending}
                          className="px-4 py-2 rounded-lg bg-amber-500 text-white text-sm font-medium hover:bg-amber-600 disabled:opacity-50 flex items-center gap-1.5"
                        >
                          {askTeacherMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                          送出問題
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* AI 問答區 */}
            <div className="border-t border-border pt-4 space-y-3">
              <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5"><Bot className="w-3.5 h-3.5" />針對此筆記提問 AI</p>
              {aiHistory.length > 0 && (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {aiHistory.map((msg, i) => (
                    <div key={i} className={`flex gap-2 ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                      <div className={`max-w-[85%] rounded-xl px-3 py-2 text-sm ${msg.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                        {msg.role === "ai" ? <Streamdown>{msg.content}</Streamdown> : <p>{msg.content}</p>}
                      </div>
                    </div>
                  ))}
                  {askAiMutation.isPending && <div className="flex gap-2"><div className="bg-muted rounded-xl px-3 py-2 text-sm text-muted-foreground flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" />思考中...</div></div>}
                  <div ref={aiBottomRef} />
                </div>
              )}
              <div className="flex gap-2">
                <input value={aiQuestion} onChange={(e) => setAiQuestion(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleAskAi(); } }} placeholder="針對這篇筆記問 AI..." disabled={askAiMutation.isPending} className="flex-1 text-sm px-3 py-2 rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50" />
                <button onClick={handleAskAi} disabled={!aiQuestion.trim() || askAiMutation.isPending} className="px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm hover:bg-primary/90 disabled:opacity-50 flex-shrink-0"><Send className="w-4 h-4" /></button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
    {/* 繪圖板覆蓋層 — 全螢幕 fixed */}
    {showNoteDrawing && (
      <div className="fixed inset-0 z-[200] bg-white dark:bg-zinc-900 flex flex-col">
        <DrawingCanvas
          noteMode
          submitLabel="儲存筆記圖片"
          onSubmit={async (dataUrl) => {
            setShowNoteDrawing(false);
            if (!selectedId) return;
            await uploadImageBase64(dataUrl, 'image/png');
          }}
          onCancel={() => setShowNoteDrawing(false)}
        />
      </div>
    )}
    </>
  );
}

// ─────────────────────────────────────────────
// DrawingNotesTab：手寫筆記獨立 Tab
// ─────────────────────────────────────────────
function DrawingNotesTab({ bookId, onGoToPage, onSwitchToLecture }: { bookId: number; onGoToPage?: (page: number) => void; onSwitchToLecture?: (unitId: number, timeSec: number) => void }) {
  const [, navigate] = useLocation();
  const isTouchDeviceForNotes = useIsTouchDevice(); // 偵測觸控裝置（iPad/平板）
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [lightboxTitle, setLightboxTitle] = useState<string>("");
  const [editingTitleId, setEditingTitleId] = useState<number | null>(null);
  const [editingTitleValue, setEditingTitleValue] = useState("");
  // 燈笥對應的筆記資料（用於燈笥中的編輯按鈕）
  const [lightboxNote, setLightboxNote] = useState<{ id: number; pageNumber: number; imageUrl: string; backgroundImageUrl?: string | null; drawingJson?: string | null; source?: string; unitId?: number | null; videoTimeSec?: number | null } | null>(null);
  // 繼續編輯的筆記資料
  const [editingNote, setEditingNote] = useState<{ id: number; pageNumber: number; imageUrl: string; backgroundImageUrl?: string | null; drawingJson?: string | null; source?: string; unitId?: number | null; videoTimeSec?: number | null } | null>(null);
  // 批次選取刪除
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const utils = trpc.useUtils();

  const updateTitleMutation = trpc.pdfImageNotes.updateTitle.useMutation({
    onSuccess: () => {
      utils.pdfImageNotes.listByBook.invalidate({ bookId });
      setEditingTitleId(null);
    },
  });
  const { data: rawNotes, isLoading } = trpc.pdfImageNotes.listByBook.useQuery(
    { bookId },
    { enabled: bookId > 0, staleTime: 0, refetchOnMount: true }
  );
  // 最新的在前（按 createdAt 降序）
  const notes = rawNotes ? [...rawNotes].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) : rawNotes;

  const deleteMutation = trpc.pdfImageNotes.delete.useMutation({
    onSuccess: () => {
      utils.pdfImageNotes.listByBook.invalidate({ bookId });
      utils.pdfImageNotes.getPagesWithNotes.invalidate({ bookId });
    },
  });

  // 批次刪除
  const batchDeleteMutation = trpc.pdfImageNotes.delete.useMutation({
    onSuccess: () => {
      utils.pdfImageNotes.listByBook.invalidate({ bookId });
      utils.pdfImageNotes.getPagesWithNotes.invalidate({ bookId });
    },
  });

  const handleBatchDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`確定刪除選取的 ${selectedIds.size} 則手稿？`)) return;
    for (const id of selectedIds) {
      await batchDeleteMutation.mutateAsync({ id });
    }
    setSelectedIds(new Set());
    setSelectMode(false);
    toast.success(`已刪除 ${selectedIds.size} 則手稿`);
  };

  // 一鍵全清除
  const handleClearAll = async () => {
    if (!notes || notes.length === 0) return;
    if (!confirm(`確定清除全部 ${notes.length} 則手稿？此操作無法復原。`)) return;
    for (const note of notes) {
      await batchDeleteMutation.mutateAsync({ id: note.id });
    }
    toast.success('已清除全部手稿');
  };

  const toggleSelect = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const saveMutation = trpc.pdfImageNotes.save.useMutation({
    onSuccess: () => {
      utils.pdfImageNotes.listByBook.invalidate({ bookId });
      setEditingNote(null);
      toast.success('手寫筆記已更新');
    },
    onError: (e) => { toast.error('儲存失敗：' + e.message); },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!notes || notes.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 text-muted-foreground">
        <PenLine className="w-12 h-12 opacity-30" />
        <p className="text-sm">尚無手寫筆記</p>
        <p className="text-xs opacity-70">在「智能書本」Tab 中點擊「手寫筆記」按鈕開始書寫</p>
      </div>
    );
  }

  // 分兩大類：智能影音（source === 'lecture'）vs 智能書本（其他）
  const lectureNotes = (notes ?? []).filter(n => (n as any).source === 'lecture');
  const bookNotes = (notes ?? []).filter(n => (n as any).source !== 'lecture');

  // 輔助：日期格式化
  const formatDateLabel = (dateStr: string) => {
    const d = new Date(dateStr);
    const today = new Date();
    const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
    const fmt = (dt: Date) => `${dt.getFullYear()}年${dt.getMonth()+1}月${dt.getDate()}日`;
    if (fmt(d) === fmt(today)) return `今天（${fmt(d)}）`;
    if (fmt(d) === fmt(yesterday)) return `昨天（${fmt(d)}）`;
    return fmt(d);
  };

  // 輔助：渲染一組筆記（日期為主要分組，同日期內再按頁碼小分組）
  const renderNoteGroup = (groupNotes: typeof notes) => {
    if (!groupNotes || groupNotes.length === 0) return null;

    // 第一層：日期分組（日期降序，最新在前）
    const byDate = groupNotes.reduce<Record<string, typeof groupNotes>>((acc, note) => {
      const d = new Date(note.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
      if (!acc[key]) acc[key] = [];
      acc[key].push(note);
      return acc;
    }, {});
    const dateKeys = Object.keys(byDate).sort((a, b) => b.localeCompare(a)); // 降序

    return (
      <div className="flex flex-col gap-4">
        {dateKeys.map(dateKey => {
          const dateNotes = byDate[dateKey];
          // 第二層：同日期內按頁碼小分組（頁碼升序）
          const byPage = dateNotes.reduce<Record<number, typeof groupNotes>>((acc, note) => {
            const pg = note.pageNumber;
            if (!acc[pg]) acc[pg] = [];
            acc[pg].push(note);
            return acc;
          }, {});
          const pages = Object.keys(byPage).map(Number).sort((a, b) => a - b);
          return (
            <div key={dateKey}>
              {/* 日期標題 */}
              <div className="flex items-center gap-2 mb-2">
                <div className="flex items-center gap-1.5 px-2.5 py-1 bg-orange-50 border border-orange-200 rounded-full">
                  <svg className="w-3 h-3 text-orange-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                  <span className="text-xs font-semibold text-orange-700">{formatDateLabel(dateKey)}</span>
                  <span className="text-xs text-orange-500">{dateNotes.length} 則</span>
                </div>
                <div className="flex-1 h-px bg-border" />
              </div>
              {/* 同日期內的頁碼小分組 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start pl-1">
                {pages.map(pg => {
                  const pageNotes = byPage[pg];
                  return (
                    <div key={pg} className="border rounded-lg overflow-hidden">
                      {/* 頁碼標題列 */}
                      <div className="flex items-center gap-2 px-3 py-2 bg-muted/50 border-b">
                        <span className="text-xs font-semibold text-foreground">第 {pg} 頁</span>
                        {pageNotes[0]?.chapterName && (
                          <span className="text-xs text-primary/70 truncate max-w-[120px]" title={pageNotes[0].chapterName}>· {pageNotes[0].chapterName}</span>
                        )}
                        <span className="text-xs text-muted-foreground">{pageNotes.length} 則</span>
                        <div className="flex-1" />
                        {onGoToPage && (
                          <button
                            className="text-xs px-2 py-0.5 rounded border border-primary/30 text-primary hover:bg-primary/10"
                            onClick={() => onGoToPage(pg)}
                          >跳到此頁</button>
                        )}
                        {selectMode && (
                          <button
                            className="text-xs px-2 py-0.5 rounded border border-orange-300 text-orange-600 hover:bg-orange-50"
                            onClick={() => {
                              const allSelected = pageNotes.every(n => selectedIds.has(n.id));
                              setSelectedIds(prev => {
                                const next = new Set(prev);
                                if (allSelected) { pageNotes.forEach(n => next.delete(n.id)); }
                                else { pageNotes.forEach(n => next.add(n.id)); }
                                return next;
                              });
                            }}
                          >{pageNotes.every(n => selectedIds.has(n.id)) ? '取消全選' : '全選此頁'}</button>
                        )}
                      </div>
                      {/* 此頁的筆記縮圖列表 */}
                      <div className="grid grid-cols-3 gap-2 p-2">
                        {pageNotes.map(note => (
                          <div
                            key={note.id}
                            className={`group relative rounded-lg overflow-hidden border bg-card transition-colors ${
                              selectMode && selectedIds.has(note.id) ? 'border-orange-500 ring-2 ring-orange-400' : 'border-border'
                            }`}
                          >
                            {/* 選取 checkbox（管理模式） */}
                            {selectMode && (
                              <div
                                className="absolute top-1.5 left-1.5 z-10 cursor-pointer"
                                onClick={() => toggleSelect(note.id)}
                              >
                                {selectedIds.has(note.id)
                                  ? <CheckSquare className="w-5 h-5 text-orange-500 drop-shadow" />
                                  : <Square className="w-5 h-5 text-white drop-shadow" />}
                              </div>
                            )}
                            {/* 縮圖 */}
                            <div
                              className="aspect-[4/3] cursor-pointer overflow-hidden bg-muted"
                              onClick={() => {
                                if (selectMode) { toggleSelect(note.id); return; }
                                setLightboxUrl(note.imageUrl);
                                setLightboxTitle(note.title ?? `第 ${note.pageNumber} 頁`);
                                setLightboxNote({ id: note.id, pageNumber: note.pageNumber, imageUrl: note.imageUrl, backgroundImageUrl: (note as any).backgroundImageUrl, drawingJson: (note as any).drawingJson, source: (note as any).source, videoTimeSec: note.videoTimeSec, unitId: note.unitId });
                              }}
                            >
                              <img
                                src={note.imageUrl}
                                alt={note.title ?? `第 ${note.pageNumber} 頁`}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            {/* 標題（可點擊編輯） */}
                            <div className="px-1.5 pt-1">
                              {editingTitleId === note.id ? (
                                <input
                                  autoFocus
                                  className="w-full text-xs border border-orange-300 rounded px-1 py-0.5 outline-none bg-orange-50"
                                  value={editingTitleValue}
                                  onChange={e => setEditingTitleValue(e.target.value)}
                                  onBlur={() => {
                                    if (editingTitleValue.trim()) {
                                      updateTitleMutation.mutate({ id: note.id, title: editingTitleValue.trim() });
                                    } else {
                                      setEditingTitleId(null);
                                    }
                                  }}
                                  onKeyDown={e => {
                                    if (e.key === 'Enter') {
                                      if (editingTitleValue.trim()) updateTitleMutation.mutate({ id: note.id, title: editingTitleValue.trim() });
                                      else setEditingTitleId(null);
                                    }
                                    if (e.key === 'Escape') setEditingTitleId(null);
                                  }}
                                />
                              ) : (
                                <p
                                  className="text-xs truncate cursor-pointer hover:text-orange-600 text-muted-foreground"
                                  title="點擊編輯標題"
                                  onClick={() => { setEditingTitleId(note.id); setEditingTitleValue(note.title ?? `第 ${note.pageNumber} 頁`); }}
                                >{note.title || `第 ${note.pageNumber} 頁`}</p>
                              )}
                            </div>
                            {/* 影片時間戳（智能影音類才顯示） */}
                            {note.videoTimeSec != null && note.videoTimeSec > 0 && !selectMode && (
                              <div className="px-1.5 pb-1">
                                <button
                                  className="w-full flex items-center gap-1 text-xs bg-amber-50 text-amber-700 hover:bg-amber-100 px-1.5 py-0.5 rounded transition-colors"
                                  title="點擊跳回影片該時間點"
                                  onClick={() => {
                                    const sec = note.videoTimeSec as number;
                                    const noteUnitId = note.unitId;
                                    if (noteUnitId && onSwitchToLecture) {
                                      onSwitchToLecture(noteUnitId, sec);
                                    } else if (noteUnitId) {
                                      navigate(`/video-course?unitId=${noteUnitId}&t=${sec}`);
                                    } else {
                                      toast.info(`截圖時間點：${formatVideoTimeColon(sec)}，請手動找到對應影片`);
                                    }
                                  }}
                                >
                                  <svg className="w-3 h-3 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20"><path d="M2 6a2 2 0 012-2h6a2 2 0 012 2v8a2 2 0 01-2 2H4a2 2 0 01-2-2V6zm12.553 1.106A1 1 0 0014 8v4a1 1 0 00.553.894l2 1A1 1 0 0018 13V7a1 1 0 00-1.447-.894l-2 1z" /></svg>
                                  <span className="truncate">影片 {formatVideoTimeColon(note.videoTimeSec as number)}</span>
                                </button>
                              </div>
                            )}
                            {/* 操作列 */}
                            {!selectMode && (
                              <div className="px-1.5 py-1 flex items-center justify-end gap-1">
                                <button
                                  className="p-1 rounded hover:bg-orange-100 text-orange-600"
                                  title="繼續編輯"
                                  onClick={() => setEditingNote({ id: note.id, pageNumber: note.pageNumber, imageUrl: note.imageUrl, backgroundImageUrl: (note as any).backgroundImageUrl, drawingJson: (note as any).drawingJson, source: (note as any).source, videoTimeSec: note.videoTimeSec, unitId: note.unitId })}
                                ><Pencil className="w-3 h-3" /></button>
                                <button
                                  className="p-1 rounded hover:bg-destructive/10 text-destructive"
                                  title="刪除筆記"
                                  onClick={() => {
                                    if (confirm(`確定刪除這則筆記？`)) {
                                      deleteMutation.mutate({ id: note.id });
                                    }
                                  }}
                                ><Trash2 className="w-3 h-3" /></button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-4xl mx-auto px-4 py-4">
        <div className="flex items-center gap-2 mb-4">
          <PenLine className="w-4 h-4 text-orange-400" />
          <h2 className="text-sm font-semibold">智能手稿</h2>
          <span className="text-xs text-muted-foreground">共 {notes.length} 則</span>
          {/* iPad 建議說明：僅在非觸控裝置顯示 */}
          {!isTouchDeviceForNotes && (
            <span className="ml-auto text-[11px] text-muted-foreground bg-muted/60 rounded-full px-2.5 py-1 flex items-center gap-1 flex-shrink-0">
              <svg className="w-3 h-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.347.05A4.98 4.98 0 0112 17a4.98 4.98 0 01-2.79-.85l-.347-.05z" /></svg>
              建議使用 iPad 搭配 Apple Pencil 以達最佳效果
            </span>
          )}
          <div className="flex-1" />
          {selectMode ? (
            <>
              {selectedIds.size > 0 && (
                <button
                  className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-destructive text-destructive-foreground hover:bg-destructive/90 font-medium"
                  onClick={handleBatchDelete}
                  disabled={batchDeleteMutation.isPending}
                >
                  <Trash2 className="w-3 h-3" />
                  刪除 {selectedIds.size} 則
                </button>
              )}
              <button
                className="text-xs px-2.5 py-1 rounded-lg border border-border hover:bg-muted"
                onClick={() => { setSelectMode(false); setSelectedIds(new Set()); }}
              >取消</button>
            </>
          ) : (
            <div className="flex items-center gap-1.5">
              {notes.length > 0 && (
                <button
                  className="text-xs px-2.5 py-1 rounded-lg border border-red-300 text-red-600 hover:bg-red-50 font-medium"
                  onClick={handleClearAll}
                  disabled={batchDeleteMutation.isPending}
                >全清除</button>
              )}
              <button
                className="text-xs px-2.5 py-1 rounded-lg border border-border hover:bg-muted"
                onClick={() => setSelectMode(true)}
              >管理</button>
            </div>
          )}
        </div>

        {/* 智能手稿：所有筆記（不分影音/書本），兩欄排列 */}
        {renderNoteGroup(notes)}
      </div>

      {/* 放大燈箱 */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex flex-col"
          onClick={() => { setLightboxUrl(null); setLightboxNote(null); }}
        >
          {/* 頂部工具列：標題 + 按鈕（不被 stopPropagation） */}
          <div className="flex items-center justify-between px-4 py-3 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3">
              <p className="text-white text-sm font-medium">{lightboxTitle}</p>

              {lightboxNote && (
                <button
                  className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-white font-medium transition-colors"
                  onClick={() => { setEditingNote(lightboxNote ? { ...lightboxNote } : null); setLightboxUrl(null); setLightboxNote(null); }}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  編輯
                </button>
              )}
            </div>
            {/* 關閉按鈕（右上角，永遠可見） */}
            <button
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-white font-medium transition-colors"
              onClick={() => { setLightboxUrl(null); setLightboxNote(null); }}
            >
              <X className="w-4 h-4" />
              關閉
            </button>
          </div>
          {/* 圖片區域：可滾動 */}
          <div className="flex-1 overflow-auto flex items-center justify-center p-4" onClick={(e) => e.stopPropagation()}>
            <img src={lightboxUrl} alt={lightboxTitle} className="max-w-full max-h-full rounded-lg shadow-2xl object-contain" />
          </div>
        </div>
      )}

      {/* 繼續編輯覆蓋層 */}
      {editingNote && (
        <div className="fixed inset-0 z-50 bg-background flex flex-col">
          <DrawingCanvas
            noteMode={true}
            saveLabel="儲存筆記"
            backgroundFit="contain"
            backgroundImage={
              // 用 backgroundImageUrl（原始 PDF 截圖）作為底圖，筆跡由 drawingJson 還原
              // 若無 backgroundImageUrl（舊筆記），才 fallback 到 imageUrl
              editingNote.backgroundImageUrl ?? undefined
            }
            initialPagesJson={editingNote.drawingJson ?? undefined}
            onSave={(imageDataUrl, pagesJson) => {
              saveMutation.mutate({
                bookId,
                pageNumber: editingNote.pageNumber,
                source: (editingNote.source as any) ?? 'book',
                imageDataUrl,
                drawingJson: pagesJson,
                id: editingNote.id,
                backgroundImageUrl: undefined,
              });
            }}
            onCancel={() => setEditingNote(null)}
            onDeleteNote={() => {
              if (confirm('確定刪除這則手寫筆記？')) {
                deleteMutation.mutate({ id: editingNote.id });
                setEditingNote(null);
              }
            }}
          />
        </div>
      )}
    </div>
  );
}
