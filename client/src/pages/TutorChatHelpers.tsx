import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Send, Loader2, FileText, User, Bot,
  X, ChevronRight, MessageSquare, Scan, BookMarked,
  ListChecks, ChevronDown, ChevronUp, BookmarkPlus, Bookmark,
  ExternalLink, CheckSquare, Square,
  Highlighter, AlertTriangle, Sparkles,
  Brain, ZoomIn, ZoomOut, Zap, Undo2, Hand, PenLine,
  HelpCircle, MessageCircleQuestion, Bell, Circle, StickyNote, MousePointer2,
  FolderOpen, Folder, Tag, Plus, Trash2, Pencil, Check,
  Search, FolderPlus, ClipboardList, AlignLeft, BookOpen,
} from "lucide-react";
import { Streamdown } from "streamdown";
import { toast } from "sonner";
import type { Source, Message } from "./TutorChatTypes";
import { ExternalAIButtons } from "@/components/ExternalAIButtons";
import { EXTERNAL_AIS } from "@/lib/externalAIs";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";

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
export function ExpandableSourceCard({ source }: { source: Source }) {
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
export function QuizCardGroup({ questions, solveBookId, solveBookTitle, sessionTitle, matchMethod, bookId, chapterId, onViewInSolveTab }: {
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

export function QuizCard({ quiz, solveBookId, solveBookTitle, currentIndex, total, onPrev, onNext, bookId, chapterId, onViewInSolveTab }: {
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
  const [showAiPopup, setShowAiPopup] = React.useState(false);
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
    setShowAiPopup(false);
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
      <div className="text-sm leading-relaxed bg-muted/20 rounded-lg p-3">
        <MarkdownRenderer>{quiz.questionText ?? ''}</MarkdownRenderer>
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
          <div className="text-sm text-blue-800"><MarkdownRenderer>{quiz.explanation ?? ''}</MarkdownRenderer></div>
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
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border transition-colors border-blue-400 text-blue-600 hover:bg-blue-50"
            onClick={() => {
              // 組合題目 + 選項文字
              const optionsText = (['A','B','C','D'] as const).map(o => {
                const t = quiz[`option${o}` as 'optionA'|'optionB'|'optionC'|'optionD'];
                return t ? `(${o})${t}` : null;
              }).filter(Boolean).join('  ');
              const fullText = [quiz.questionText, optionsText].filter(Boolean).join('\n');
              // 自動複製
              navigator.clipboard.writeText(fullText).catch(() => {
                const ta = document.createElement('textarea');
                ta.value = fullText;
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
              });
              setShowAiPopup(prev => !prev);
            }}
          >
            🤖 問 AI
          </button>
        </div>
      )}

      {/* 問 AI 彈出按鈕列 */}
      {showAiPopup && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-3">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-blue-700">🤖 題目已複製！選擇 AI 開始提問：</p>
            <button className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setShowAiPopup(false)}>✕</button>
          </div>
          <ExternalAIButtons
            prompt={[quiz.questionText, (['A','B','C','D'] as const).map(o => { const t = quiz[`option${o}` as 'optionA'|'optionB'|'optionC'|'optionD']; return t ? `(${o})${t}` : null; }).filter(Boolean).join('  ')].filter(Boolean).join('\n')}
            layout="row"
            size="sm"
          />
        </div>
      )}

      {/* AI 詳解區域 */}
      {aiExplanation && (
        <div className="bg-purple-50 border border-purple-100 rounded-lg p-3">
          <p className="text-xs font-semibold text-purple-700 mb-1">✨ AI 詳解</p>
          <div className="text-sm text-purple-800"><MarkdownRenderer>{aiExplanation ?? ''}</MarkdownRenderer></div>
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
          onClick={() => { setShowAiPopup(false); onPrev(); }}
          disabled={currentIndex === 0}
          className="flex-1 flex items-center justify-center gap-1 py-2 rounded-lg text-sm border border-border hover:bg-muted/30 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          ‹ 上一題
        </button>
        <button
          onClick={() => { setShowAiPopup(false); onNext(); }}
          disabled={currentIndex === total - 1}
          className="flex-1 flex items-center justify-center gap-1 py-2 rounded-lg text-sm border border-border hover:bg-muted/30 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          下一題 ›
        </button>
      </div>
    </div>
  );
}

export function SourceBadge({ source }: { source: Source }) {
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

export function MessageBubble({ message, onFollowUp, bookId, question, subjectName, onDetailAsk, onMarkDetailDone }: { message: Message; onFollowUp?: (q: string) => void; bookId?: number; question?: string; subjectName?: string; onDetailAsk?: (q: string) => void; onMarkDetailDone?: () => void }) {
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
export function HistorySidebar({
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
export function OcrConfirmDialog({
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
export function LessonPointsTab({ bookId, subjectName, onAskAI, chapterId }: { bookId: number; subjectName?: string; onAskAI: (q: string) => void; chapterId?: number }) {
  const { data: groups, isLoading } = trpc.tutorChat.getLessonPointsByBook.useQuery(
    { bookId },
    { enabled: !!bookId, staleTime: 5 * 60 * 1000 }
  );
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [openChapters, setOpenChapters] = useState<Record<string, boolean>>({});

  // 當 chapterId 改變時，自動展開對應章節
  useEffect(() => {
    if (chapterId != null) {
      setOpenChapters({ [String(chapterId)]: true });
      setExpandedId(null);
    }
  }, [chapterId]);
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

  // 搜尋篩選 + 章節篩選
  const filteredGroups = useMemo(() => {
    if (!groups) return [];
    let result = groups;
    // 有選章節且無搜尋時，只顯示該章節
    if (chapterId != null && !searchKeyword.trim()) {
      result = result.filter(g => g.chapterId === chapterId);
      return result;
    }
    if (!searchKeyword.trim()) return result;
    const kw = searchKeyword.trim().toLowerCase();
    return result.map(g => ({
      ...g,
      points: g.points.filter(p =>
        p.question.toLowerCase().includes(kw) ||
        (p.explanation ?? '').toLowerCase().includes(kw)
      ),
    })).filter(g => g.points.length > 0);
  }, [groups, searchKeyword, chapterId]);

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



      {/* 當前章節提示 */}
      {chapterId != null && !searchKeyword && (() => {
        const currentGroup = groups?.find(g => g.chapterId === chapterId);
        return currentGroup ? (
          <div className="text-xs text-primary bg-primary/10 border border-primary/20 rounded-lg px-3 py-2">
            📖 目前章節：<span className="font-medium">{currentGroup.chapterTitle}</span>
          </div>
        ) : null;
      })()}

      <p className="text-xs text-muted-foreground">
        {searchKeyword
          ? `搜尋「${searchKeyword}」：找到 ${filteredGroups.reduce((s, g) => s + g.points.length, 0)} 個知識點`
          : chapterId != null
            ? `共 ${totalCount} 個知識點，已展開目前章節`
            : `共 ${totalCount} 個知識點，預設摺疊，點擊章節展開`
        }
      </p>

      {/* 章節列表（預設摺疊，節縮排在章底下） */}
      {(() => {
        // 分離頂層章節（無 parentChapterId）和子章節（有 parentChapterId）
        const topGroups = filteredGroups.filter(g => !g.parentChapterId);
        const childGroups = filteredGroups.filter(g => !!g.parentChapterId);
        // 如果全部都有 parentChapterId（例如只有節沒有章），直接全部顯示
        const hasTopLevel = topGroups.length > 0;

        const renderGroup = (group: typeof filteredGroups[0], isChild = false) => {
          const key = group.chapterId != null ? String(group.chapterId) : '__no_chapter__';
          const isOpen = openChapters[key] === true;
          return (
            <div key={key} className={`border border-border rounded-xl overflow-hidden ${isChild ? 'ml-4 border-primary/20' : ''}`}>
              <button
                className={`w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-left ${
                  isChild ? 'bg-primary/5 hover:bg-primary/10' : 'bg-muted/50 hover:bg-muted'
                }`}
                onClick={() => toggleChapter(key)}
              >
                <span className="truncate">{isChild ? '▸ ' : ''}{group.chapterTitle}</span>
                <span className="text-xs text-muted-foreground ml-2 flex-shrink-0">
                  {group.points.length} 個知識點 {isOpen ? '▲' : '▼'}
                </span>
              </button>
              {isOpen && (
                <div className="divide-y divide-border">
                  {group.points.map((lp) => (
                    <div key={lp.id} className="px-4 py-2">
                      <div className="flex items-start gap-2">
                        <button
                          className="flex-1 text-left text-foreground hover:text-primary py-1"
                          onClick={() => setExpandedId(expandedId === lp.id ? null : lp.id)}
                        >
                          <span className="font-medium">{lp.question}</span>
                          {lp.sourcePage && <span className="ml-2 text-xs text-muted-foreground">📖 p.{lp.sourcePage}</span>}
                        </button>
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
                        <div className="mt-2 mb-1 bg-primary/5 border border-primary/15 rounded-lg p-3 text-foreground leading-relaxed">
                          <MarkdownRenderer>{lp.explanation ?? ''}</MarkdownRenderer>
                          {lp.hint && <p className="mt-2 text-xs text-muted-foreground italic">💡 {lp.hint}</p>}
                          <div className="mt-2 flex items-center gap-3">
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
            </div>
          );
        };

        if (!hasTopLevel) {
          // 全部都是子章節，直接平鋪顯示（不縮排）
          return filteredGroups.map(g => renderGroup(g, false));
        }

        return topGroups.map(topGroup => {
          const topKey = topGroup.chapterId != null ? String(topGroup.chapterId) : '__no_chapter__';
          const children = childGroups.filter(g => g.parentChapterId === topGroup.chapterId);
          const isTopOpen = openChapters[topKey] === true;
          if (children.length === 0) {
            // 無子章節，直接渲染
            return renderGroup(topGroup, false);
          }
          // 有子章節：章本身不顯示知識點，只作為展開容器
          return (
            <div key={topKey} className="border border-border rounded-xl overflow-hidden">
              <button
                className="w-full flex items-center justify-between px-4 py-3 bg-muted/50 hover:bg-muted text-sm font-medium text-left"
                onClick={() => toggleChapter(topKey)}
              >
                <span className="truncate">{topGroup.chapterTitle}</span>
                <span className="text-xs text-muted-foreground ml-2 flex-shrink-0">
                  {children.reduce((s, c) => s + c.points.length, 0) + topGroup.points.length} 個知識點 {isTopOpen ? '▲' : '▼'}
                </span>
              </button>
              {isTopOpen && (
                <div className="px-3 py-2 space-y-2 bg-background">
                  {children.length > 0
                    ? children.map(child => renderGroup(child, true))
                    : topGroup.points.length > 0 && (
                      <div className="divide-y divide-border border border-border rounded-lg overflow-hidden">
                        {topGroup.points.map((lp) => (
                          <div key={lp.id} className="px-4 py-2">
                            <div className="flex items-start gap-2">
                              <button
                                className="flex-1 text-left text-foreground hover:text-primary py-1"
                                onClick={() => setExpandedId(expandedId === lp.id ? null : lp.id)}
                              >
                                <span className="font-medium">{lp.question}</span>
                                {lp.sourcePage && <span className="ml-2 text-xs text-muted-foreground">📖 p.{lp.sourcePage}</span>}
                              </button>
                              <button
                                className={`flex-shrink-0 mt-1 text-xs px-2 py-0.5 rounded border ${
                                  savedIds.has(lp.id) ? 'border-primary/30 text-primary bg-primary/10' : 'border-border text-muted-foreground hover:border-primary hover:text-primary'
                                }`}
                                onClick={() => !savedIds.has(lp.id) && handleSave(lp)}
                                disabled={saveMutation.isPending}
                              >{savedIds.has(lp.id) ? '✓ 已收藏' : '+ 收藏'}</button>
                            </div>
                            {expandedId === lp.id && (
                              <div className="mt-2 mb-1 bg-primary/5 border border-primary/15 rounded-lg p-3 text-foreground leading-relaxed whitespace-pre-wrap">
                                <p>{lp.explanation}</p>
                                {lp.hint && <p className="mt-2 text-xs text-muted-foreground italic">💡 {lp.hint}</p>}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )
                  }
                </div>
              )}
            </div>
          );
        });
      })()}
    </div>
  );
}

// ─── 練習題 Tab ────────────────────────────────────────────────────────────────────────────────
export function PracticeTab({ bookId, subjectName, bookTitle, isTabVisible }: { bookId: number; subjectName?: string; bookTitle?: string; isTabVisible?: (key: string) => boolean }) {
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
                            <div className="mt-1"><MarkdownRenderer>{q.referenceAnswer ?? ''}</MarkdownRenderer></div>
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
                        <div className="text-sm font-medium text-foreground leading-relaxed">
                          <MarkdownRenderer>{currentQ.question ?? ''}</MarkdownRenderer>
                        </div>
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
                            <MarkdownRenderer>{currentQ.explanation ?? ''}</MarkdownRenderer>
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
                                <div className="text-sm font-medium text-foreground leading-relaxed">
                                  <MarkdownRenderer>{qbVariationQ.question ?? ''}</MarkdownRenderer>
                                </div>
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
                                    <MarkdownRenderer>{qbVariationQ.explanation ?? ''}</MarkdownRenderer>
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

// ─── 貼回AI筆記 Tab Panel（橫向 Tab + 大預覽 + AI 比較分析）─────────────────────
export type PasteNoteCard = { id: string; title: string; aiKey: string; content: string; content2?: string; saving: boolean; saved: boolean; };

// 從智能筆記叫回的選擇器
function RecallNoteSelector({ bookId, onSelect, onClose }: {
  bookId: string | number;
  onSelect: (notes: { title: string; aiKey: string; content: string }[]) => void;
  onClose: () => void;
}) {
  const [keyword, setKeyword] = React.useState('');
  const [selected, setSelected] = React.useState<Set<number>>(new Set());
  const [debouncedKeyword, setDebouncedKeyword] = React.useState('');
  React.useEffect(() => {
    const t = setTimeout(() => setDebouncedKeyword(keyword), 400);
    return () => clearTimeout(t);
  }, [keyword]);

  const { data: notes = [], isLoading } = trpc.savedNotes.list.useQuery({
    bookId: bookId ? parseInt(String(bookId)) : undefined,
    keyword: debouncedKeyword || undefined,
    folderName: 'AI 筆記',
    pageSize: 50,
  });

  const AI_LABEL: Record<string, string> = {
    chatgpt: 'ChatGPT', google_ai: 'Gemini', gemini: 'Gemini', claude: 'Claude',
    perplexity: 'Perplexity', grok: 'Grok', deepseek: 'DeepSeek',
    doubao: '豆包', meta: 'Meta AI', google_search: 'Google', other: '其他',
  };

  const toggle = (id: number) => {
    setSelected(prev => {
      const s = new Set(prev);
      s.has(id) ? s.delete(id) : s.add(id);
      return s;
    });
  };

  const handleConfirm = async () => {
    const chosen = (notes as any[]).filter(n => selected.has(n.id));
    if (chosen.length === 0) return;
    // 取得完整 content（list 已包含 content 欄位）
    const cards = chosen.map((n: any) => ({
      title: n.title || '',
      aiKey: n.aiSource || 'other',
      content: n.content || '',
    }));
    onSelect(cards);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="bg-background rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <span className="text-sm font-semibold">📚 從智能筆記叫回</span>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-3 border-b border-border">
          <input
            autoFocus
            type="text"
            value={keyword}
            onChange={e => setKeyword(e.target.value)}
            placeholder="搜尋筆記標題或問題..."
            className="w-full text-sm px-3 py-2 rounded-lg border border-border bg-muted/30 focus:outline-none focus:ring-1 focus:ring-emerald-400/50"
          />
        </div>
        <div className="overflow-y-auto" style={{ maxHeight: '320px' }}>
          {isLoading && (
            <div className="flex items-center justify-center py-8 text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin mr-2" /><span className="text-xs">載入中...</span>
            </div>
          )}
          {!isLoading && (notes as any[]).length === 0 && (
            <div className="text-center py-8 text-muted-foreground text-xs">找不到筆記</div>
          )}
          {(notes as any[]).map((note: any) => {
            const isSelected = selected.has(note.id);
            const aiLabel = AI_LABEL[note.aiSource] || note.aiSource || '未知';
            return (
              <button
                key={note.id}
                onClick={() => toggle(note.id)}
                className={`w-full text-left px-4 py-3 border-b border-border/50 transition-colors flex items-start gap-3 ${
                  isSelected ? 'bg-emerald-50 dark:bg-emerald-950/20' : 'hover:bg-muted/30'
                }`}
              >
                <div className={`mt-0.5 w-4 h-4 rounded border flex-shrink-0 flex items-center justify-center ${
                  isSelected ? 'bg-emerald-500 border-emerald-500' : 'border-border'
                }`}>
                  {isSelected && <Check className="w-3 h-3 text-white" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-medium truncate">{note.title}</div>
                  {note.question && <div className="text-[10px] text-muted-foreground truncate mt-0.5">{note.question}</div>}
                  <div className="flex items-center gap-2 mt-1">
                    {note.aiSource && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">{aiLabel}</span>
                    )}
                    {note.pdfPage && (
                      <span className="text-[10px] text-muted-foreground">第 {note.pdfPage} 頁</span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
        <div className="flex items-center justify-between px-4 py-3 border-t border-border bg-muted/20">
          <span className="text-xs text-muted-foreground">已選 {selected.size} 張</span>
          <div className="flex gap-2">
            <button onClick={onClose} className="text-xs px-3 py-1.5 rounded-lg border border-border text-muted-foreground hover:bg-muted/30">取消</button>
            <button
              onClick={handleConfirm}
              disabled={selected.size === 0}
              className="text-xs px-4 py-1.5 rounded-lg bg-emerald-500 text-white hover:bg-emerald-600 disabled:opacity-40 font-medium"
            >載入 {selected.size > 0 ? `${selected.size} 張` : ''}筆記</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PasteNoteTabPanel({
  currentPage,
  pasteNoteCards,
  setPasteNoteCards,
  bookId,
  selectedChapterId,
  pasteNoteMutation,
  utils,
  lastOcrText,
  folderName: folderNameProp,
}: {
  currentPage: number;
  pasteNoteCards: PasteNoteCard[];
  setPasteNoteCards: React.Dispatch<React.SetStateAction<PasteNoteCard[]>>;
  bookId: string | number;
  selectedChapterId?: number;
  pasteNoteMutation: any;
  utils: any;
  lastOcrText?: string; // 上次截圖辨識的題目文字
  folderName?: string; // 自訂資料夾名稱（預設為 'AI 筆記'）
}) {
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);
  const [showRecall, setShowRecall] = useState(false);
  const [compareSaved, setCompareSaved] = useState(false); // 比較分析是否已儲存
  const [compareSaving, setCompareSaving] = useState(false); // 比較分析儲存中
  // 重複內容對話框 state
  const [dupDialog, setDupDialog] = useState<{
    open: boolean;
    existingId: number;
    existingTitle: string;
    pendingCard: PasteNoteCard | null;
    pendingTitle: string;
  }>({ open: false, existingId: 0, existingTitle: '', pendingCard: null, pendingTitle: '' });
  const checkDuplicateQuery = trpc.savedNotes.checkDuplicate;
  const overwriteMutation = trpc.savedNotes.overwrite.useMutation();

  // localStorage key（依書本區分）
  const COMPARE_KEY = `ibrain_compare_${bookId}`;

  // 多 AI 評論卡片型別
  type CompareReviewCard = { id: string; aiKey: string; content: string; };
  // 比較分析相關 state（持久化到 localStorage）
  const [compareResult, setCompareResultRaw] = useState<string | null>(() => {
    try { const s = localStorage.getItem(COMPARE_KEY); if (s) return JSON.parse(s).compareResult ?? null; } catch {} return null;
  });
  // 多 AI 評論卡片（持久化到 localStorage）
  const [reviewCards, setReviewCardsRaw] = useState<CompareReviewCard[]>(() => {
    try {
      const s = localStorage.getItem(COMPARE_KEY);
      if (s) {
        const parsed = JSON.parse(s);
        // 向下相容：若有舊的 compareResult，轉成第一張卡片
        if (parsed.reviewCards) return parsed.reviewCards;
        if (parsed.compareResult) return [{ id: 'legacy', aiKey: 'other', content: parsed.compareResult }];
      }
    } catch {}
    return [];
  });
  const [showCompare, setShowCompareRaw] = useState<boolean>(() => {
    try { const s = localStorage.getItem(COMPARE_KEY); if (s) return JSON.parse(s).showCompare ?? false; } catch {} return false;
  });
  const [standardAnswer, setStandardAnswerRaw] = useState<string>(() => {
    try { const s = localStorage.getItem(COMPARE_KEY); if (s) return JSON.parse(s).standardAnswer ?? ''; } catch {} return '';
  });
  const [questionType, setQuestionType] = useState<'choice' | 'essay' | null>(null);
  const [selectedChoice, setSelectedChoiceRaw] = useState<string>(() => {
    try { const s = localStorage.getItem(COMPARE_KEY); if (s) return JSON.parse(s).selectedChoice ?? ''; } catch {} return '';
  });
  const [questionText, setQuestionTextRaw] = useState<string>(() => {
    try { const s = localStorage.getItem(COMPARE_KEY); if (s) return JSON.parse(s).questionText ?? (lastOcrText ?? ''); } catch {} return lastOcrText ?? '';
  });

  // 封裝儲存到 localStorage 的輔助函數
  const saveCompareState = React.useCallback((patch: Record<string, unknown>) => {
    try {
      const prev = JSON.parse(localStorage.getItem(COMPARE_KEY) ?? '{}');
      localStorage.setItem(COMPARE_KEY, JSON.stringify({ ...prev, ...patch }));
    } catch {}
  }, [COMPARE_KEY]);

  const setCompareResult = (v: string | null) => { setCompareResultRaw(v); saveCompareState({ compareResult: v }); };
  const setReviewCards = (v: CompareReviewCard[] | ((prev: CompareReviewCard[]) => CompareReviewCard[])) => {
    setReviewCardsRaw(prev => {
      const next = typeof v === 'function' ? v(prev) : v;
      saveCompareState({ reviewCards: next });
      return next;
    });
  };
  const setShowCompare = (v: boolean) => { setShowCompareRaw(v); saveCompareState({ showCompare: v }); };
  const setStandardAnswer = (v: string) => { setStandardAnswerRaw(v); saveCompareState({ standardAnswer: v }); };
  const setSelectedChoice = (v: string | ((p: string) => string)) => {
    setSelectedChoiceRaw(prev => {
      const next = typeof v === 'function' ? v(prev) : v;
      saveCompareState({ selectedChoice: next });
      return next;
    });
  };
  const setQuestionText = (v: string) => { setQuestionTextRaw(v); saveCompareState({ questionText: v }); };

  const compareAiMutation = trpc.tutorChat.compareAiAnswers.useMutation();

  // 當 lastOcrText 更新時，同步到 questionText（僅在 questionText 為空時）
  // 若文字包含《辨識文字》格式，只取《辨識文字》那段作為題目
  React.useEffect(() => {
    if (lastOcrText) {
      // 嘗試解析《辨識文字》格式
      const ocrMatch = lastOcrText.match(/[《<]辨識文字[》>][：:]?\s*([\s\S]*?)(?=[《<]解析[》>]|$)/i);
      const extractedQuestion = ocrMatch ? ocrMatch[1].trim() : lastOcrText;
      if (!questionText) {
        setQuestionText(extractedQuestion);
        // 清空舊的標準答案，因為這是新的題目
        setStandardAnswer('');
        setSelectedChoice('');
      }
    }
  }, [lastOcrText]);

  // 當 questionText 變更時，AI 自動判斷題型（防抖 500ms）
  const prevQuestionTypeRef = React.useRef<'choice' | 'essay' | null>(null);
  React.useEffect(() => {
    if (!questionText.trim()) { setQuestionType(null); prevQuestionTypeRef.current = null; return; }
    const timer = setTimeout(async () => {
      // 簡單規則判斷：含有 (A) (B) (C) 或 A. B. C. 等選項格式 → 選擇題
      const choicePattern = /[\(\uff08][ABCDE][\)\uff09]|^[ABCDE][.\u3001\u3002]|[ABCDE]\s*[.\u3001\u3002\uff1a:]/m;
      const newType = choicePattern.test(questionText) ? 'choice' : 'essay';
      // 題型變更時，清空舊的標準答案和選項
      if (newType !== prevQuestionTypeRef.current && prevQuestionTypeRef.current !== null) {
        setStandardAnswer('');
        setSelectedChoice('');
      }
      prevQuestionTypeRef.current = newType;
      setQuestionType(newType);
    }, 500);
    return () => clearTimeout(timer);
  }, [questionText]);

  // 從智能筆記叫回多張卡片（清空舊的，換成新的）
  const handleRecallNotes = (notes: { title: string; aiKey: string; content: string }[]) => {
    const newCards = notes.map(n => ({
      id: Date.now().toString() + Math.random().toString(36).slice(2),
      title: n.title,
      aiKey: n.aiKey || 'other',
      content: n.content,
      saving: false,
      saved: true, // 已從筆記叫回，標記為已儲存
    }));
    // 叫回新筆記時，清空舊卡片，換成新的
    setPasteNoteCards(newCards);
    if (newCards.length > 0) {
      setActiveCardId(newCards[0].id);
      setShowCompare(false);
      toast.success(`已載入 ${newCards.length} 張筆記`);
    }
  };

  // 當卡片列表變動時，確保 activeCardId 有效
  React.useEffect(() => {
    if (pasteNoteCards.length === 0) {
      setActiveCardId(null);
    } else if (!activeCardId || !pasteNoteCards.find(c => c.id === activeCardId)) {
      setActiveCardId(pasteNoteCards[0].id);
    }
  }, [pasteNoteCards, activeCardId]);

  const activeCard = pasteNoteCards.find(c => c.id === activeCardId) ?? null;

  const MAX_PASTE_CARDS = 3; // 最多比較 3 家 AI
  const handleAddCard = () => {
    if (pasteNoteCards.length >= MAX_PASTE_CARDS) {
      toast.error(`最多只能比較 ${MAX_PASTE_CARDS} 家 AI，免得內容太長！`, { duration: 2000 });
      return;
    }
    const newCard: PasteNoteCard = { id: Date.now().toString(), title: '', aiKey: 'google_ai', content: '', saving: false, saved: false };
    setPasteNoteCards(prev => [...prev, newCard]);
    setActiveCardId(newCard.id);
    setShowCompare(false);
  };

  // 群組 ID（同一次貼回操作的所有卡片共用）
  const sessionGroupIdRef = React.useRef<string>((() => {
    try { const s = localStorage.getItem(COMPARE_KEY); if (s) return JSON.parse(s).sessionGroupId ?? ''; } catch {} return '';
  })());
  // 確保每次貼回操作有一個持久的 groupId
  const getOrCreateGroupId = React.useCallback(() => {
    if (!sessionGroupIdRef.current) {
      const newId = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      sessionGroupIdRef.current = newId;
      saveCompareState({ sessionGroupId: newId });
    }
    return sessionGroupIdRef.current;
  }, [saveCompareState]);
  // 群組名稱：第N頁 YYYY/M/D
  const getGroupName = React.useCallback(() => {
    const dateStr = new Date().toLocaleDateString('zh-TW');
    return `第${currentPage}頁 ${dateStr}`;
  }, [currentPage]);

  // 實際執行儲存的內部函數
  const doSaveCard = (card: PasteNoteCard, title: string) => {
    const groupId = getOrCreateGroupId();
    const groupName = getGroupName();
    pasteNoteMutation.mutate({
      bookId: parseInt(String(bookId)),
      chapterId: selectedChapterId,
      title,
      content: card.content.trim(),
      aiSource: card.aiKey as any,
      folderName: folderNameProp ?? 'AI 筆記',
      pdfPage: currentPage,
      groupId,
      groupName,
      // noteType: undefined → 不標記為 ai_answer，讓筆記正常出現在「AI 筆記」資料夾
    }, {
      onSuccess: () => {
        setPasteNoteCards(prev => prev.map(c => c.id === card.id ? { ...c, saving: false, saved: true } : c));
        toast.success(`「${title.slice(0, 20)}」已儲存！`, { duration: 2000 });
        utils.savedNotes.list.invalidate();
        utils.savedNotes.totalCount.invalidate();
      },
      onError: () => {
        setPasteNoteCards(prev => prev.map(c => c.id === card.id ? { ...c, saving: false } : c));
        toast.error('儲存失敗，請稍後再試');
      },
    });
  };

  // 對外的儲存入口：先偵測重複，再決定覆蓋或另存
  const handleSaveCard = async (card: PasteNoteCard) => {
    if (!card.content.trim()) return;
    const aiLabel = EXTERNAL_AIS.find(a => a.key === card.aiKey)?.label ?? (card.aiKey === 'other' ? '其他 AI' : card.aiKey);
    const title = card.title.trim() || `AI 筆記（${aiLabel}）：${new Date().toLocaleDateString('zh-TW')}`;
    setPasteNoteCards(prev => prev.map(c => c.id === card.id ? { ...c, saving: true } : c));
    try {
      // 呼叫 checkDuplicate 偵測相同內容
      const result = await checkDuplicateQuery.query({
        bookId: parseInt(String(bookId)) || 0,
        content: card.content.trim(),
        folderName: folderNameProp ?? 'AI 筆記',
      });
      if (result.duplicate && result.existingTitle !== title) {
        // 有重複且標題不同 → 彈出對話框
        setPasteNoteCards(prev => prev.map(c => c.id === card.id ? { ...c, saving: false } : c));
        setDupDialog({
          open: true,
          existingId: result.existingId!,
          existingTitle: result.existingTitle!,
          pendingCard: card,
          pendingTitle: title,
        });
        return;
      }
    } catch {
      // 偵測失敗就直接另存
    }
    doSaveCard(card, title);
  };

  const handleCompare = async () => {
    const cardsWithContent = pasteNoteCards.filter(c => c.content.trim());
    if (cardsWithContent.length < 1) {
      toast.error('請先貼入 AI 的回答');
      return;
    }
    setCompareLoading(true);
    setShowCompare(true);
    setCompareResult(null);
    setCompareSaved(false);
    try {
      const prompt = cardsWithContent.map((c) => {
        const aiLabel = EXTERNAL_AIS.find(a => a.key === c.aiKey)?.label ?? (c.aiKey === 'other' ? '其他 AI' : c.aiKey);
        // 如果有第二次回答，分開列出
        if (c.content2 && c.content2.trim()) {
          return `【${aiLabel}（第一次回答）】\n${c.content.trim()}\n\n---\n\n【${aiLabel}（第二次回答）】\n${c.content2.trim()}`;
        }
        return `【${aiLabel}】\n${c.content.trim()}`;
      }).join('\n\n---\n\n');

      // 選擇題且有標準答案時，加入對照判斷
      const finalStandardAnswer = questionType === 'choice' && selectedChoice ? selectedChoice : undefined;
      const result = await compareAiMutation.mutateAsync({
        answers: prompt,
        questionText: questionText || undefined,
        standardAnswer: finalStandardAnswer,
      });
      setCompareResult(result);
    } catch (e) {
      setCompareResult('比較分析失敗，請稍後再試。');
    } finally {
      setCompareLoading(false);
    }
  };

  // 儲存比較分析結果到智能筆記（含各 AI 個別回答）
  const handleSaveCompareResult = async () => {
    const reviewCardsWithContent = reviewCards.filter(c => c.content.trim());
    if (reviewCardsWithContent.length === 0 || !bookId) return;
    setCompareSaving(true);
    const dateStr = new Date().toLocaleDateString('zh-TW');
    const groupId = getOrCreateGroupId();
    const groupName = getGroupName();
    const cardsWithContent = pasteNoteCards.filter(c => c.content.trim());

    try {
      // 先儲存各 AI 個別回答（同一 groupId，folderName: 比較分析）
      for (const card of cardsWithContent) {
        const aiLabel = EXTERNAL_AIS.find(a => a.key === card.aiKey)?.label ?? (card.aiKey === 'other' ? '其他 AI' : card.aiKey);
        const cardTitle = card.title.trim() || `${aiLabel}：${dateStr}`;
        // 儲存第一次回答
        await new Promise<void>((resolve, reject) => {
          pasteNoteMutation.mutate({
            bookId: parseInt(String(bookId)) || 0,
            chapterId: selectedChapterId,
            title: cardTitle,
            content: card.content.trim(),
            aiSource: card.aiKey as any,
            folderName: folderNameProp ?? '比較分析',
            pdfPage: currentPage,
            groupId,
            groupName,
            noteType: 'ai_answer',
            questionText: questionText || undefined,
          }, { onSuccess: () => resolve(), onError: () => reject() });
        });
        // 如果有第二次回答，額外儲存一筆
        if (card.content2 && card.content2.trim()) {
          await new Promise<void>((resolve, reject) => {
            pasteNoteMutation.mutate({
              bookId: parseInt(String(bookId)) || 0,
              chapterId: selectedChapterId,
              title: `${cardTitle}（第二次）`,
              content: card.content2!.trim(),
              aiSource: card.aiKey as any,
              folderName: folderNameProp ?? '比較分析',
              pdfPage: currentPage,
              groupId,
              groupName,
              noteType: 'ai_answer',
              questionText: questionText || undefined,
            }, { onSuccess: () => resolve(), onError: () => reject() });
          });
        }
      }

      // 儲存各張評論卡片（支援多個 AI 評論）
      for (let i = 0; i < reviewCardsWithContent.length; i++) {
        const rc = reviewCardsWithContent[i];
        const rcAiLabel = EXTERNAL_AIS.find(a => a.key === rc.aiKey)?.label ?? (rc.aiKey === 'other' ? '其他 AI' : rc.aiKey);
        const compareTitle = reviewCardsWithContent.length === 1
          ? `比較分析：${dateStr}`
          : `比較分析（${rcAiLabel}）：${dateStr}`;
        const rc_content = rc.content.trim();
        await new Promise<void>((resolve, reject) => {
          pasteNoteMutation.mutate({
            bookId: parseInt(String(bookId)) || 0,
            chapterId: selectedChapterId,
            title: compareTitle,
            content: rc_content,
            aiSource: rc.aiKey === 'other' ? null : rc.aiKey as any,
            folderName: folderNameProp ?? '比較分析',
            pdfPage: currentPage,
            groupId,
            groupName,
            noteType: 'compare',
            questionText: questionText || undefined,
            compareResult: rc_content,
          }, { onSuccess: () => resolve(), onError: () => reject() });
        });
      }

      setCompareSaving(false);
      setCompareSaved(true);
      // 儲存完成後重置 sessionGroupId，下次比較分析會產生新的 groupId
      sessionGroupIdRef.current = '';
      saveCompareState({ sessionGroupId: '' });
      toast.success('比較分析已儲存到「比較分析」資料夾！', { duration: 2000 });
      utils.savedNotes.list.invalidate();
      utils.savedNotes.totalCount.invalidate();
      utils.savedNotes.getFolders.invalidate();
    } catch {
      setCompareSaving(false);
      toast.error('儲存失敗，請稍後再試');
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
      {/* 重複內容對話框 */}
      {dupDialog.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-background rounded-xl shadow-xl p-6 max-w-sm w-full mx-4">
            <div className="text-base font-semibold mb-2">偵測到相同內容的筆記</div>
            <p className="text-sm text-muted-foreground mb-1">已有一筆相同內容的筆記：</p>
            <p className="text-sm font-medium text-foreground mb-4 px-2 py-1 bg-muted rounded">「{dupDialog.existingTitle}」</p>
            <p className="text-sm text-muted-foreground mb-4">要覆蓋舊筆記（更新標題），還是另存新筆記？</p>
            <div className="flex gap-2 justify-end">
              <button
                className="px-3 py-1.5 text-sm rounded border border-border hover:bg-muted"
                onClick={() => setDupDialog(d => ({ ...d, open: false }))}
              >取消</button>
              <button
                className="px-3 py-1.5 text-sm rounded border border-border hover:bg-muted"
                onClick={() => {
                  if (dupDialog.pendingCard) doSaveCard(dupDialog.pendingCard, dupDialog.pendingTitle);
                  setDupDialog(d => ({ ...d, open: false }));
                }}
              >另存新筆記</button>
              <button
                className="px-3 py-1.5 text-sm rounded bg-primary text-primary-foreground hover:bg-primary/90"
                onClick={() => {
                  overwriteMutation.mutate(
                    { id: dupDialog.existingId, title: dupDialog.pendingTitle },
                    {
                      onSuccess: () => {
                        toast.success(`已覆蓋旧筆記標題！`, { duration: 2000 });
                        utils.savedNotes.list.invalidate();
                      },
                      onError: () => toast.error('覆蓋失敗'),
                    }
                  );
                  setDupDialog(d => ({ ...d, open: false }));
                }}
              >覆蓋舊筆記</button>
            </div>
          </div>
        </div>
      )}
      {/* 橫向 Tab 列 */}
      <div className="flex-shrink-0 border-b border-border bg-muted/20">
        <div className="flex items-center gap-0 overflow-x-auto px-2 pt-2">
          {pasteNoteCards.map((card, idx) => {
            const aiInfo = EXTERNAL_AIS.find(a => a.key === card.aiKey);
            // 如果同一個 AI 有多張卡片，在 Tab 名稱後加編號
            const sameAiCards = pasteNoteCards.filter(c => c.aiKey === card.aiKey);
            const sameAiIndex = sameAiCards.findIndex(c => c.id === card.id);
            const baseLabel = aiInfo?.label || (card.aiKey === 'other' ? '其他' : `卡片 ${idx + 1}`);
            const autoLabel = sameAiCards.length > 1 ? `${baseLabel} ${sameAiIndex + 1}` : baseLabel;
            const tabLabel = card.title.trim() || autoLabel;
            const isActive = card.id === activeCardId && !showCompare;
            return (
              <button
                key={card.id}
                onClick={() => { setActiveCardId(card.id); setShowCompare(false); }}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-t-lg border border-b-0 mr-1 flex-shrink-0 transition-colors ${
                  isActive
                    ? 'bg-background border-border text-foreground'
                    : 'bg-muted/40 border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/60'
                }`}
              >
                {aiInfo && <span className={`inline-block w-2 h-2 rounded-full ${aiInfo.color}`} />}
                <span className="max-w-[80px] truncate">{tabLabel}</span>
                {card.content2 !== undefined && <span className="text-[9px] text-emerald-500 font-bold">×2</span>}
                {card.saved && <span className="text-emerald-500 text-[10px]">✓</span>}
                <button
                  className="ml-0.5 text-muted-foreground hover:text-destructive"
                  onClick={e => {
                    e.stopPropagation();
                    const remaining = pasteNoteCards.filter(c => c.id !== card.id);
                    setPasteNoteCards(remaining);
                    if (activeCardId === card.id) {
                      setActiveCardId(remaining.length > 0 ? remaining[remaining.length - 1].id : null);
                    }
                    // 若不同 AI 來源少於 2 個，清空比較結果並退出比較分析模式
                    const distinctSources = new Set(remaining.filter(c => c.content.trim()).map(c => c.aiKey)).size;
                    if (distinctSources < 2) {
                      setShowCompare(false);
                      setCompareResult('');
                    }
                  }}
                  title="刪除此卡片"
                ><X className="w-3 h-3" /></button>
              </button>
            );
          })}
          {/* 新增卡片按鈕（最多 3 家） */}
          <button
            onClick={handleAddCard}
            disabled={pasteNoteCards.length >= MAX_PASTE_CARDS}
            className={`flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-t-lg flex-shrink-0 ${
              pasteNoteCards.length >= MAX_PASTE_CARDS
                ? 'text-muted-foreground cursor-not-allowed opacity-50'
                : 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/20'
            }`}
            title={pasteNoteCards.length >= MAX_PASTE_CARDS ? `最多比較 ${MAX_PASTE_CARDS} 家 AI` : '新增卡片'}
          ><Plus className="w-3.5 h-3.5" /> 新增{pasteNoteCards.length >= MAX_PASTE_CARDS ? ` (${MAX_PASTE_CARDS}/${MAX_PASTE_CARDS})` : ''}</button>
          {/* 叫回筆記按鈕（暫時關閉） */}
          {/* <button
            onClick={() => setShowRecall(true)}
            className="flex items-center gap-1 px-2.5 py-1.5 text-xs text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/20 rounded-t-lg flex-shrink-0"
            title="從智能筆記叫回"
          ><FolderOpen className="w-3.5 h-3.5" /> 叫回筆記</button> */}
          {/* 比較分析 Tab：至少 2 個有內容的卡片就顯示 */}
          {pasteNoteCards.filter(c => c.content.trim()).length >= 2 && (
            <button
              onClick={() => { setShowCompare(true); setActiveCardId(null); }}
              className={`flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-t-lg border border-b-0 mr-1 flex-shrink-0 transition-colors ${
                showCompare
                  ? 'bg-background border-border text-purple-600'
                  : 'bg-muted/40 border-transparent text-purple-500 hover:bg-purple-50 dark:hover:bg-purple-950/20'
              }`}
            >
              <Sparkles className="w-3 h-3" /> 比較分析
            </button>
          )}
        </div>
      </div>

      {/* 內容區 */}
      <div className="flex-1 overflow-y-auto p-3">
        {/* 比較分析面板 */}
        {showCompare && (
          <div className="space-y-4 py-2">
            {/* 標題 */}
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-purple-600">✨ AI 答案比較分析</span>
            </div>

            {/* 複製比較 Prompt 按鈕 */}
            <div className="rounded-xl border border-orange-200 dark:border-orange-800 bg-orange-50/50 dark:bg-orange-950/20 p-3 space-y-2">
              <div className="flex items-center gap-1.5">
                <span className="text-sm">💡</span>
                <span className="text-xs font-medium text-orange-700 dark:text-orange-300">複製比較 Prompt，貼到另一家 AI 分析</span>
              </div>
              <p className="text-[10px] text-orange-600 dark:text-orange-400">將各家 AI 的回答整理成 Prompt，貼到另一家 AI，讓 AI 評論 AI！<span className="ml-1 text-orange-500 font-medium">(最多 3 則)</span></p>
              {(() => {
                const buildPrompt = () => {
                  const cardsWithContent = pasteNoteCards.filter(c => c.content.trim());
                  const aiAnswers = cardsWithContent.map(c => {
                    const aiLabel = EXTERNAL_AIS.find(a => a.key === c.aiKey)?.label ?? (c.aiKey === 'other' ? '其他 AI' : c.aiKey);
                    const parts = [`【${aiLabel} 的回答】`, c.content.trim()];
                    if (c.content2?.trim()) parts.push(`\n【${aiLabel} 第二次回答】`, c.content2.trim());
                    return parts.join('\n');
                  }).join('\n\n---\n\n');
                  return `以下是不同 AI 對同一題目的回答，請比較各家回答的正確性，指出哪個答案正確、哪個有誤，並說明理由：\n\n${aiAnswers}\n\n請給出：1. 哪個 AI 的答案最正確 2. 各家回答的差異與錯誤之處`;
                };
                return (
                  <>
                    {/* 複製按鈕 */}
                    <button
                      className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-lg font-medium bg-orange-500 hover:bg-orange-600 text-white transition-colors w-full justify-center"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(buildPrompt());
                          toast.success('比較 Prompt 已複製！貼到另一家 AI 即可分析 📋', { duration: 2500 });
                        } catch {
                          toast.error('複製失敗，請稍後再試');
                        }
                      }}
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" /></svg>
                      複製比較 Prompt
                    </button>
                    {/* 各家 AI 按鈕：複製後開啟對應 AI */}
                    <div className="pt-1">
                      <p className="text-[10px] text-orange-600 dark:text-orange-400 mb-1.5">點任一 AI 按鈕，自動複製並開啟，再將 Prompt 貼上即可：</p>
                      <div className="flex flex-wrap gap-1.5">
                        {EXTERNAL_AIS.filter(a => !a.hidden).map(ai => (
                          <button
                            key={ai.key}
                            className={`flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg font-medium text-white transition-colors ${ai.color} ${ai.hoverColor}`}
                            onClick={async () => {
                              const prompt = buildPrompt();
                              const win = window.open(ai.baseUrl, '_blank');
                              try {
                                await navigator.clipboard.writeText(prompt);
                                toast.success(`已複製並開啟 ${ai.label}！請將 Prompt 貼上 📋`, { duration: 2500 });
                              } catch {
                                if (!win) window.location.href = ai.baseUrl;
                              }
                            }}
                          >
                            <svg className="w-3 h-3 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor"><path d={ai.icon} /></svg>
                            {ai.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>

            {/* AI 評論貼回區 + 儲存筆記 */}
            <div className="rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50/50 dark:bg-purple-950/20 p-3 space-y-2">
              {/* 標題列 */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm">📝</span>
                  <span className="text-xs font-medium text-purple-700 dark:text-purple-300">貼回 AI 的評論結果</span>
                  <span className="text-[10px] text-purple-500 dark:text-purple-400">(最多 3 則評論)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {/* 新增評論按鈕（最多 3 張） */}
                  <button
                    onClick={() => {
                      if (reviewCards.length >= 3) {
                        toast.error('最多新增 3 張評論，免得內容太長！', { duration: 2000 });
                        return;
                      }
                      const newId = `rc_${Date.now()}`;
                      // 新卡片插入到最前面，空白輸入框在上方
                      setReviewCards(prev => [{ id: newId, aiKey: 'other', content: '' }, ...prev]);
                      setCompareSaved(false);
                    }}
                    disabled={reviewCards.length >= 3}
                    className={`flex items-center gap-1 text-xs px-2 py-1 rounded-lg font-medium border transition-colors ${
                      reviewCards.length >= 3
                        ? 'border-muted text-muted-foreground cursor-not-allowed opacity-50'
                        : 'border-purple-300 text-purple-600 hover:bg-purple-100 dark:hover:bg-purple-900/30'
                    }`}
                    title={reviewCards.length >= 3 ? '最多 3 張評論' : '新增評論'}
                  >
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
                    新增評論{reviewCards.length >= 3 ? ' (3/3)' : ''}
                  </button>
                  {/* 儲存筆記按鈕 */}
                  {reviewCards.some(c => c.content.trim()) && (
                    <button
                      onClick={handleSaveCompareResult}
                      disabled={compareSaving || compareSaved}
                      className={`flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg font-medium transition-colors ${
                        compareSaved
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                          : 'border border-emerald-400 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 disabled:opacity-50'
                      }`}
                    >
                      {compareSaving ? <Loader2 className="w-3 h-3 animate-spin" /> : compareSaved ? <Check className="w-3 h-3" /> : <BookmarkPlus className="w-3 h-3" />}
                      {compareSaved ? '已儲存' : '儲存筆記'}
                    </button>
                  )}
                </div>
              </div>

              {/* 評論卡片列表 */}
              {reviewCards.length === 0 ? (
                <div
                  className="w-full text-xs p-3 rounded-lg border-2 border-dashed border-purple-200 dark:border-purple-700 bg-background text-center text-muted-foreground cursor-pointer hover:border-purple-400 transition-colors"
                  onClick={() => {
                    setReviewCards([{ id: `rc_${Date.now()}`, aiKey: 'other', content: '' }]);
                    setCompareSaved(false);
                  }}
                >
                  💬 點擊新增第一張評論，將 AI 的評論結果貼入...
                </div>
              ) : (
                <div className="space-y-2">
                  {reviewCards.map((rc, idx) => (
                    <div key={rc.id} className="rounded-lg border border-purple-200 dark:border-purple-700 bg-background p-2 space-y-1.5">
                      {/* 卡片標題列：AI 來源選擇 + 刪除 */}
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-muted-foreground shrink-0">評論 AI：</span>
                        <div className="flex flex-wrap gap-1 flex-1">
                          {EXTERNAL_AIS.filter(a => !a.hidden && a.key !== 'google_ai').map(ai => (
                            <button
                              key={ai.key}
                              onClick={() => { setReviewCards(prev => prev.map(c => c.id === rc.id ? { ...c, aiKey: ai.key } : c)); setCompareSaved(false); }}
                              className={`flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-md font-medium transition-colors ${
                                rc.aiKey === ai.key
                                  ? `${ai.color} text-white`
                                  : 'bg-muted text-muted-foreground hover:bg-muted/80'
                              }`}
                            >
                              <svg className="w-2.5 h-2.5 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor"><path d={ai.icon} /></svg>
                              {ai.label}
                            </button>
                          ))}
                          <button
                            onClick={() => { setReviewCards(prev => prev.map(c => c.id === rc.id ? { ...c, aiKey: 'other' } : c)); setCompareSaved(false); }}
                            className={`text-[10px] px-1.5 py-0.5 rounded-md font-medium transition-colors ${
                              rc.aiKey === 'other' ? 'bg-gray-600 text-white' : 'bg-muted text-muted-foreground hover:bg-muted/80'
                            }`}
                          >其他 AI</button>
                        </div>
                        {reviewCards.length > 1 && (
                          <button
                            onClick={() => { setReviewCards(prev => prev.filter(c => c.id !== rc.id)); setCompareSaved(false); }}
                            className="shrink-0 text-[10px] text-red-400 hover:text-red-600 px-1 py-0.5 rounded hover:bg-red-50 dark:hover:bg-red-950/20 transition-colors"
                            title="刪除此評論"
                          >✕</button>
                        )}
                      </div>
                      {/* 評論內容 */}
                      {rc.content ? (
                        <div className="relative group">
                          <div className="w-full text-xs p-2.5 rounded-lg border border-border bg-muted/30 prose prose-xs dark:prose-invert max-w-none">
                            <Streamdown>{rc.content}</Streamdown>
                          </div>
                          <button
                            className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 transition-opacity text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground hover:bg-accent"
                            onClick={() => { setReviewCards(prev => prev.map(c => c.id === rc.id ? { ...c, content: '' } : c)); setCompareSaved(false); }}
                          >清除</button>
                        </div>
                      ) : (
                        <textarea
                          value={rc.content}
                          onChange={e => {
                            const val = e.target.value;
                            setReviewCards(prev => prev.map(c => c.id === rc.id ? { ...c, content: val } : c));
                            setCompareSaved(false);
                          }}
                          placeholder={`將 ${EXTERNAL_AIS.find(a => a.key === rc.aiKey)?.label ?? '其他 AI'} 的評論結果貼入這裡...`}
                          className="w-full text-xs p-2 rounded-lg border border-border bg-background resize-y focus:outline-none focus:ring-1 focus:ring-purple-400/50"
                          style={{ minHeight: idx === 0 && reviewCards.length === 1 ? '180px' : '120px' }}
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 卡片編輯面板 */}
        {!showCompare && activeCard && (
          <div className="space-y-3">
            {/* 標題輸入 */}
            <div className="flex gap-1.5 items-center">
              <input
                type="text"
                value={activeCard.title}
                onChange={e => setPasteNoteCards(prev => prev.map(c => c.id === activeCard.id ? { ...c, title: e.target.value, saved: false } : c))}
                placeholder="筆記標題（如：第1題、重點觀念...）"
                className="flex-1 text-sm px-3 py-2 rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-emerald-400/50"
              />
              <button
                title="自動擷取標題"
                onClick={() => {
                  // 從回答內容中擷取標題
                  const text = activeCard.content || '';
                  if (!text.trim()) return;
                  let title = '';
                  // 將文字分行，排除空行、《辨識文字》標記行、純標點符號行
                  const lines = text.split('\n').map((l: string) => l.trim()).filter((l: string) => {
                    if (!l) return false;
                    if (/[《》「」<>]辨識文字/.test(l)) return false;
                    if (/\*{0,2}[《「<]辨識文字/.test(l)) return false;
                    if (/^[-=*_]{3,}$/.test(l)) return false;
                    return true;
                  });
                  const firstLine = lines[0] || '';
                  // 移除 markdown 符號（**、#、>等）再取前 12 字
                  const cleaned = firstLine.replace(/^[#*>\s]+/, '').replace(/\*\*/g, '').trim();
                  title = cleaned.slice(0, 12);
                  if (title) {
                    setPasteNoteCards(prev => prev.map(c => c.id === activeCard.id ? { ...c, title, saved: false } : c));
                  }
                }}
                className="shrink-0 text-[11px] px-2 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors whitespace-nowrap"
              >✨ 自動</button>
            </div>

            {/* AI 來源選擇 */}
            <div>
              <div className="text-[10px] text-muted-foreground mb-1.5">來源 AI</div>
              <div className="flex flex-wrap gap-1.5">
                {EXTERNAL_AIS.filter(a => a.key !== 'google_search' && !a.hidden).map(ai => (
                  <button
                    key={ai.key}
                    className={`text-[10px] px-2.5 py-1 rounded-full font-medium transition-colors border ${
                      activeCard.aiKey === ai.key
                        ? `${ai.color} text-white border-transparent`
                        : 'bg-muted text-muted-foreground border-transparent hover:border-border'
                    }`}
                    onClick={() => setPasteNoteCards(prev => prev.map(c => c.id === activeCard.id ? { ...c, aiKey: ai.key, saved: false } : c))}
                  >{ai.label}</button>
                ))}
                <button
                  className={`text-[10px] px-2.5 py-1 rounded-full font-medium transition-colors border ${
                    activeCard.aiKey === 'other'
                      ? 'bg-gray-500 text-white border-transparent'
                      : 'bg-muted text-muted-foreground border-transparent hover:border-border'
                  }`}
                  onClick={() => setPasteNoteCards(prev => prev.map(c => c.id === activeCard.id ? { ...c, aiKey: 'other', saved: false } : c))}
                >其他</button>
              </div>
            </div>

            {/* 內容輸入（大文字框） */}
            <div className="space-y-2">
              <textarea
                value={activeCard.content}
                onChange={e => {
                  const cleaned = e.target.value
                    .replace(/\\\$/g, '$')
                    .replace(/\\\(/g, '(')
                    .replace(/\\\)/g, ')')
                    .replace(/\\\[/g, '[')
                    .replace(/\\\]/g, ']');
                  setPasteNoteCards(prev => prev.map(c => c.id === activeCard.id ? { ...c, content: cleaned, saved: false } : c));
                }}
                placeholder="將 AI 回答貼入這裡..."
                className="w-full text-xs p-3 rounded-lg border border-border bg-background resize-y focus:outline-none focus:ring-1 focus:ring-emerald-400/50"
                style={{ minHeight: '160px' }}
              />
            </div>

            {/* 大預覽區 */}
            {activeCard.content.trim() && (
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-[10px] text-muted-foreground font-medium">📄 預覽</div>
                  <button
                    className={`flex items-center gap-1 text-[10px] px-2.5 py-1 rounded-full font-medium transition-colors border ${
                      activeCard.saved
                        ? 'border-emerald-300 text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30 cursor-default'
                        : activeCard.saving
                          ? 'border-border text-muted-foreground cursor-wait'
                          : 'border-emerald-400 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                    }`}
                    disabled={activeCard.saved || activeCard.saving}
                    onClick={() => handleSaveCard(activeCard)}
                  >
                    {activeCard.saved ? '✓ 已儲存到智能筆記' : activeCard.saving ? '儲存中...' : '💾 儲存到智能筆記'}
                  </button>
                </div>
                <div className="text-sm leading-relaxed">
                  <MarkdownRenderer>{activeCard.content}</MarkdownRenderer>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 空狀態 */}
        {!showCompare && pasteNoteCards.length === 0 && (
          <div className="text-center py-10 text-muted-foreground">
            <StickyNote className="w-10 h-10 mx-auto mb-3 opacity-25" />
            <p className="text-sm font-medium mb-1">還沒有 AI 筆記</p>
            <p className="text-xs opacity-60 mb-4">貼入新筆記，或從智能筆記叫回已儲存的筆記</p>
            <div className="flex items-center justify-center gap-2">
              <button
                onClick={handleAddCard}
                className="inline-flex items-center gap-1.5 text-sm px-4 py-2 rounded-lg bg-emerald-500 text-white hover:bg-emerald-600 font-medium"
              ><Plus className="w-4 h-4" /> 新增卡片</button>
              {/* 叫回筆記按鈕（暫時關閉） */}
            </div>
          </div>
        )}
      </div>
      {/* 叫回筆記選擇器（暫時關閉） */}
    </div>
  );
}
