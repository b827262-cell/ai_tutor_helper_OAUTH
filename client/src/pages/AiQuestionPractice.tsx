/**
 * 智能題庫 - 學生練習介面
 * 功能：題庫列表、練習設定、作答、結果詳解
 */
import { useState, useEffect, useCallback } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import {
  BookOpen, Brain, Clock, Trophy, ChevronLeft, ChevronRight,
  CheckCircle2, XCircle, AlertCircle, Loader2, ArrowLeft,
  BarChart2, RotateCcw, Home, History
} from "lucide-react";

type PracticeView = 'list' | 'setup' | 'practice' | 'result' | 'history';

// ==================== 題庫列表 ====================
function ExamList({
  onSelect,
  onHistory,
}: {
  onSelect: (exam: any) => void;
  onHistory: () => void;
}) {
  const [categoryFilter, setCategoryFilter] = useState('');
  const { data: exams = [], isLoading } = trpc.aiStudent.listPublished.useQuery(
    categoryFilter ? { category: categoryFilter } : undefined
  );

  const categories = [...new Set(exams.map((e: any) => e.category).filter(Boolean))];

  const difficultyLabel = (d: string) => ({ easy: '簡單', medium: '中等', hard: '困難', mixed: '混合' }[d] || d);
  const difficultyColor = (d: string) => ({
    easy: 'text-green-600', medium: 'text-amber-600', hard: 'text-red-600', mixed: 'text-blue-600'
  }[d] || '');

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Brain className="w-5 h-5 text-primary" />
            智能題庫練習
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">選擇題庫開始練習，AI 出題，即時批改</p>
        </div>
        <Button variant="outline" size="sm" onClick={onHistory}>
          <History className="w-4 h-4 mr-2" />練習記錄
        </Button>
      </div>

      {categories.length > 0 && (
        <div className="flex gap-2 flex-wrap">
          <Button
            variant={categoryFilter === '' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setCategoryFilter('')}
          >
            全部
          </Button>
          {categories.map(cat => (
            <Button
              key={cat}
              variant={categoryFilter === cat ? 'default' : 'outline'}
              size="sm"
              onClick={() => setCategoryFilter(cat)}
            >
              {cat}
            </Button>
          ))}
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin" /></div>
      ) : exams.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-muted-foreground">
            <BookOpen className="w-12 h-12 mb-3 opacity-30" />
            <p className="font-medium">目前沒有可練習的題庫</p>
            <p className="text-sm mt-1">請等待管理員發布題庫</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {exams.map((exam: any) => (
            <Card
              key={exam.id}
              className="cursor-pointer hover:shadow-md transition-all hover:border-primary/50"
              onClick={() => onSelect(exam)}
            >
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-base leading-snug">{exam.title}</CardTitle>
                  {exam.pointCost > 0 && (
                    <Badge variant="secondary" className="flex-shrink-0 text-amber-700 bg-amber-50">
                      {exam.pointCost} 點
                    </Badge>
                  )}
                </div>
                {exam.description && (
                  <CardDescription className="text-xs line-clamp-2">{exam.description}</CardDescription>
                )}
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-3 text-sm">
                  <span className="flex items-center gap-1">
                    <BookOpen className="w-3.5 h-3.5 text-muted-foreground" />
                    {exam.questionCount ?? 0} 題
                  </span>
                  <span className={`font-medium ${difficultyColor(exam.difficulty)}`}>
                    {difficultyLabel(exam.difficulty)}
                  </span>
                  {exam.category && (
                    <Badge variant="outline" className="text-xs">{exam.category}</Badge>
                  )}
                </div>
                <Button className="w-full mt-3" size="sm">
                  開始練習
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

// ==================== 練習設定 ====================
function PracticeSetup({
  exam,
  onStart,
  onBack,
}: {
  exam: any;
  onStart: (settings: { questionCount?: number; difficulty: string }) => void;
  onBack: () => void;
}) {
  const [settings, setSettings] = useState({
    questionCount: Math.min(20, exam.questionCount || 10),
    difficulty: 'all',
    useAll: true,
  });

  return (
    <div className="max-w-md mx-auto space-y-6">
      <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2">
        <ArrowLeft className="w-4 h-4 mr-1" />返回列表
      </Button>
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{exam.title}</CardTitle>
          {exam.description && <CardDescription>{exam.description}</CardDescription>}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="bg-muted/50 rounded-lg p-3 text-center">
              <p className="text-2xl font-bold text-primary">{exam.questionCount ?? 0}</p>
              <p className="text-muted-foreground">題庫總題數</p>
            </div>
            <div className="bg-muted/50 rounded-lg p-3 text-center">
              <p className="text-2xl font-bold text-primary">{exam.pointCost || '免費'}</p>
              <p className="text-muted-foreground">{exam.pointCost ? '點/次' : '練習'}</p>
            </div>
          </div>
          <Separator />
          <div className="space-y-3">
            <div>
              <Label>練習題數</Label>
              <div className="flex items-center gap-3 mt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.useAll}
                    onChange={e => setSettings(s => ({ ...s, useAll: e.target.checked }))}
                    className="w-4 h-4"
                  />
                  <span className="text-sm">全部 {exam.questionCount} 題</span>
                </label>
              </div>
              {!settings.useAll && (
                <Select
                  value={String(settings.questionCount)}
                  onValueChange={v => setSettings(s => ({ ...s, questionCount: parseInt(v) }))}
                >
                  <SelectTrigger className="mt-2">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[5, 10, 15, 20, 30].filter(n => n <= exam.questionCount).map(n => (
                      <SelectItem key={n} value={String(n)}>{n} 題</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            <div>
              <Label>難度篩選</Label>
              <Select value={settings.difficulty} onValueChange={v => setSettings(s => ({ ...s, difficulty: v }))}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部難度</SelectItem>
                  <SelectItem value="easy">只練簡單題</SelectItem>
                  <SelectItem value="medium">只練中等題</SelectItem>
                  <SelectItem value="hard">只練困難題</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <Button
            className="w-full"
            size="lg"
            onClick={() => onStart({
              questionCount: settings.useAll ? undefined : settings.questionCount,
              difficulty: settings.difficulty,
            })}
          >
            <Brain className="w-4 h-4 mr-2" />開始練習
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

// ==================== 作答介面 ====================
function PracticeSession({
  attemptId,
  examTitle,
  questions,
  onSubmit,
}: {
  attemptId: number;
  examTitle: string;
  questions: any[];
  onSubmit: (answers: { questionId: number; userAnswer: string }[]) => void;
}) {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [showConfirm, setShowConfirm] = useState(false);

  const submitMutation = trpc.aiStudent.submitAnswers.useMutation({
    onSuccess: (data) => onSubmit(data),
    onError: (e) => toast.error(e.message),
  });

  const currentQ = questions[currentIdx];
  const answeredCount = Object.keys(answers).length;
  const progress = (answeredCount / questions.length) * 100;

  const handleAnswer = (questionId: number, answer: string) => {
    setAnswers(prev => ({ ...prev, [questionId]: answer }));
    // 自動跳到下一題
    if (currentIdx < questions.length - 1) {
      setTimeout(() => setCurrentIdx(i => i + 1), 300);
    }
  };

  const handleSubmit = () => {
    const answerList = questions.map(q => ({
      questionId: q.id,
      userAnswer: answers[q.id] || 'X',
    }));
    submitMutation.mutate({ attemptId, answers: answerList });
    setShowConfirm(false);
  };

  const unansweredCount = questions.length - answeredCount;

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* 進度條 */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium">{examTitle}</span>
          <span className="text-muted-foreground">{answeredCount} / {questions.length} 題</span>
        </div>
        <Progress value={progress} className="h-2" />
      </div>

      {/* 題目導覽 */}
      <div className="flex flex-wrap gap-1.5">
        {questions.map((q, idx) => (
          <button
            key={q.id}
            onClick={() => setCurrentIdx(idx)}
            className={`w-8 h-8 text-xs rounded-md font-medium transition-colors ${
              idx === currentIdx
                ? 'bg-primary text-primary-foreground'
                : answers[q.id]
                ? 'bg-green-100 text-green-700 border border-green-300'
                : 'bg-muted text-muted-foreground hover:bg-accent'
            }`}
          >
            {idx + 1}
          </button>
        ))}
      </div>

      {/* 當前題目 */}
      <Card>
        <CardContent className="pt-5">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-sm font-bold text-muted-foreground">第 {currentIdx + 1} 題</span>
            <Badge variant="outline" className="text-xs">
              {{ easy: '簡單', medium: '中等', hard: '困難' }[currentQ?.difficulty] || currentQ?.difficulty}
            </Badge>
          </div>
          <p className="text-base font-medium mb-4 leading-relaxed">{currentQ?.question}</p>
          <div className="space-y-2">
            {currentQ?.options && Object.entries(currentQ.options as Record<string, string>).map(([k, v]) => (
              <button
                key={k}
                onClick={() => handleAnswer(currentQ.id, k)}
                className={`w-full text-left p-3 rounded-lg border-2 transition-all text-sm ${
                  answers[currentQ.id] === k
                    ? 'border-primary bg-primary/10 font-medium'
                    : 'border-border hover:border-primary/50 hover:bg-accent/50'
                }`}
              >
                <span className="font-bold mr-2">{k}.</span>{v}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* 導覽按鈕 */}
      <div className="flex items-center justify-between">
        <Button
          variant="outline"
          onClick={() => setCurrentIdx(i => Math.max(0, i - 1))}
          disabled={currentIdx === 0}
        >
          <ChevronLeft className="w-4 h-4 mr-1" />上一題
        </Button>
        {currentIdx < questions.length - 1 ? (
          <Button onClick={() => setCurrentIdx(i => i + 1)}>
            下一題<ChevronRight className="w-4 h-4 ml-1" />
          </Button>
        ) : (
          <Button onClick={() => setShowConfirm(true)} variant="default">
            <Trophy className="w-4 h-4 mr-2" />交卷
          </Button>
        )}
      </div>

      {/* 交卷確認 */}
      <Dialog open={showConfirm} onOpenChange={setShowConfirm}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>確認交卷</DialogTitle>
          </DialogHeader>
          <div className="py-2 space-y-2">
            <p className="text-sm">已作答：<span className="font-bold text-green-600">{answeredCount} 題</span></p>
            {unansweredCount > 0 && (
              <p className="text-sm text-amber-600 flex items-center gap-1">
                <AlertCircle className="w-4 h-4" />
                尚有 {unansweredCount} 題未作答（將計為錯誤）
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowConfirm(false)}>繼續作答</Button>
            <Button onClick={handleSubmit} disabled={submitMutation.isPending}>
              {submitMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              確認交卷
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ==================== 結果頁面 ====================
function PracticeResult({
  result,
  onRetry,
  onBack,
}: {
  result: any;
  onRetry: () => void;
  onBack: () => void;
}) {
  const [showDetail, setShowDetail] = useState(false);
  const percentage = result.percentage || Math.round((result.correctCount / result.totalQuestions) * 100);

  const gradeInfo = percentage >= 80
    ? { label: '優秀', color: 'text-green-600', bg: 'bg-green-50', icon: '🎉' }
    : percentage >= 60
    ? { label: '及格', color: 'text-amber-600', bg: 'bg-amber-50', icon: '👍' }
    : { label: '需加強', color: 'text-red-600', bg: 'bg-red-50', icon: '💪' };

  const wrongAnswers = (result.answers || []).filter((a: any) => !a.isCorrect);

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* 成績卡 */}
      <Card className={gradeInfo.bg}>
        <CardContent className="py-6 text-center">
          <p className="text-5xl mb-2">{gradeInfo.icon}</p>
          <p className={`text-4xl font-bold ${gradeInfo.color}`}>{percentage}%</p>
          <p className={`text-lg font-medium mt-1 ${gradeInfo.color}`}>{gradeInfo.label}</p>
          <p className="text-muted-foreground mt-2 text-sm">
            答對 {result.correctCount} 題 / 共 {result.totalQuestions} 題
          </p>
        </CardContent>
      </Card>

      {/* 統計 */}
      <div className="grid grid-cols-3 gap-3">
        <Card className="text-center p-3">
          <p className="text-2xl font-bold text-green-600">{result.correctCount}</p>
          <p className="text-xs text-muted-foreground">答對</p>
        </Card>
        <Card className="text-center p-3">
          <p className="text-2xl font-bold text-red-500">{result.totalQuestions - result.correctCount}</p>
          <p className="text-xs text-muted-foreground">答錯</p>
        </Card>
        <Card className="text-center p-3">
          <p className="text-2xl font-bold text-primary">{result.totalQuestions}</p>
          <p className="text-xs text-muted-foreground">總題數</p>
        </Card>
      </div>

      {/* 操作按鈕 */}
      <div className="flex gap-3">
        <Button variant="outline" onClick={onBack} className="flex-1">
          <ArrowLeft className="w-4 h-4 mr-2" />返回列表
        </Button>
        <Button onClick={onRetry} className="flex-1">
          <RotateCcw className="w-4 h-4 mr-2" />再練一次
        </Button>
      </div>

      {/* 詳解 */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">詳細解析</CardTitle>
            <Button variant="ghost" size="sm" onClick={() => setShowDetail(!showDetail)}>
              {showDetail ? '收起' : '展開'}
            </Button>
          </div>
        </CardHeader>
        {showDetail && (
          <CardContent className="space-y-4">
            {(result.answers || []).map((a: any, idx: number) => (
              <div key={a.questionId} className={`p-3 rounded-lg border-l-4 ${a.isCorrect ? 'border-green-500 bg-green-50/50' : 'border-red-400 bg-red-50/50'}`}>
                <div className="flex items-start gap-2">
                  {a.isCorrect
                    ? <CheckCircle2 className="w-4 h-4 text-green-600 flex-shrink-0 mt-0.5" />
                    : <XCircle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
                  }
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium mb-1">Q{idx + 1}. {a.question}</p>
                    {a.options && (
                      <div className="space-y-0.5 mb-2">
                        {Object.entries(a.options as Record<string, string>).map(([k, v]) => (
                          <p key={k} className={`text-xs ${
                            k === a.correctAnswer ? 'text-green-700 font-medium' :
                            k === a.userAnswer && !a.isCorrect ? 'text-red-600 line-through' :
                            'text-muted-foreground'
                          }`}>
                            {k === a.correctAnswer ? '✓ ' : k === a.userAnswer && !a.isCorrect ? '✗ ' : ''}{k}. {v}
                          </p>
                        ))}
                      </div>
                    )}
                    {!a.isCorrect && (
                      <p className="text-xs text-muted-foreground">
                        你的答案：<span className="text-red-600 font-medium">{a.userAnswer}</span>
                        　正確答案：<span className="text-green-600 font-medium">{a.correctAnswer}</span>
                      </p>
                    )}
                    {a.explanation && (
                      <p className="text-xs text-muted-foreground mt-1 italic border-t pt-1">
                        解析：{a.explanation}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </CardContent>
        )}
      </Card>
    </div>
  );
}

// ==================== 練習歷史 ====================
function PracticeHistory({ onBack }: { onBack: () => void }) {
  const { data, isLoading } = trpc.aiStudent.getHistory.useQuery();
  const attempts = data?.attempts || [];

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2">
        <ArrowLeft className="w-4 h-4 mr-1" />返回列表
      </Button>
      <h2 className="text-lg font-semibold">練習記錄</h2>
      {isLoading ? (
        <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin" /></div>
      ) : attempts.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-muted-foreground">
            <History className="w-12 h-12 mb-3 opacity-30" />
            <p>尚無練習記錄</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {attempts.map((a: any) => {
            const pct = Math.round((a.correctCount / a.totalQuestions) * 100);
            return (
              <Card key={a.id} className="p-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm">{a.examTitle || '未知題庫'}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {a.submittedAt ? new Date(a.submittedAt).toLocaleString('zh-TW') : ''}
                      {a.examCategory && ` · ${a.examCategory}`}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className={`text-lg font-bold ${pct >= 80 ? 'text-green-600' : pct >= 60 ? 'text-amber-600' : 'text-red-500'}`}>
                      {pct}%
                    </p>
                    <p className="text-xs text-muted-foreground">{a.correctCount}/{a.totalQuestions} 題</p>
                  </div>
                </div>
                <Progress value={pct} className="h-1.5 mt-2" />
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ==================== 主頁面 ====================
export default function AiQuestionPractice() {
  const [view, setView] = useState<PracticeView>('list');
  const [selectedExam, setSelectedExam] = useState<any | null>(null);
  const [practiceData, setPracticeData] = useState<{
    attemptId: number;
    examTitle: string;
    questions: any[];
  } | null>(null);
  const [resultData, setResultData] = useState<any | null>(null);
  // 扣點確認對話框狀態
  const [pointConfirm, setPointConfirm] = useState<{
    open: boolean;
    settings: { questionCount?: number; difficulty: string } | null;
  }>({ open: false, settings: null });

  const { data: balanceData } = trpc.credits.getBalance.useQuery();
  const balance = balanceData?.balance ?? 0;

  const startMutation = trpc.aiStudent.startPractice.useMutation({
    onSuccess: (data) => {
      setPracticeData({
        attemptId: data.attemptId,
        examTitle: data.examTitle,
        questions: data.questions,
      });
      setView('practice');
    },
    onError: (e) => toast.error(e.message),
  });

  const handleSelectExam = (exam: any) => {
    setSelectedExam(exam);
    setView('setup');
  };

  const doStartPractice = (settings: { questionCount?: number; difficulty: string }) => {
    if (!selectedExam) return;
    startMutation.mutate({
      examId: selectedExam.id,
      questionCount: settings.questionCount,
      difficulty: settings.difficulty as any,
    });
  };

  const handleStartPractice = (settings: { questionCount?: number; difficulty: string }) => {
    if (!selectedExam) return;
    // 若有點數費用，先顯示確認對話框
    if (selectedExam.pointCost > 0) {
      setPointConfirm({ open: true, settings });
    } else {
      doStartPractice(settings);
    }
  };

  const handleSubmitResult = (answers: any) => {
    setResultData(answers);
    setView('result');
  };

  const handleRetry = () => {
    setView('setup');
    setPracticeData(null);
    setResultData(null);
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto py-6 px-4 max-w-4xl">
        {startMutation.isPending && (
          <div className="fixed inset-0 bg-background/80 flex items-center justify-center z-50">
            <div className="text-center">
              <Loader2 className="w-8 h-8 animate-spin mx-auto mb-3 text-primary" />
              <p className="text-sm text-muted-foreground">正在準備題目...</p>
            </div>
          </div>
        )}
        {view === 'list' && (
          <ExamList
            onSelect={handleSelectExam}
            onHistory={() => setView('history')}
          />
        )}
        {view === 'setup' && selectedExam && (
          <PracticeSetup
            exam={selectedExam}
            onStart={handleStartPractice}
            onBack={() => setView('list')}
          />
        )}
        {view === 'practice' && practiceData && (
          <PracticeSession
            attemptId={practiceData.attemptId}
            examTitle={practiceData.examTitle}
            questions={practiceData.questions}
            onSubmit={handleSubmitResult}
          />
        )}
        {view === 'result' && resultData && (
          <PracticeResult
            result={resultData}
            onRetry={handleRetry}
            onBack={() => { setView('list'); setSelectedExam(null); setResultData(null); }}
          />
        )}
        {view === 'history' && (
          <PracticeHistory onBack={() => setView('list')} />
        )}
      </div>

      {/* 扣點確認對話框 */}
      <AlertDialog
        open={pointConfirm.open}
        onOpenChange={(open) => {
          if (!open) setPointConfirm({ open: false, settings: null });
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>💳 確認扣除點數</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  此題庫需要消耗點數才能練習，請確認是否繼續。
                </p>
                <div className="rounded-md bg-muted px-4 py-3 space-y-1.5">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">題庫名稱</span>
                    <span className="font-medium">{selectedExam?.title}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">本次扣除</span>
                    <span className="font-bold text-amber-600">{selectedExam?.pointCost} 點</span>
                  </div>
                  <div className="flex justify-between text-sm border-t pt-1.5 mt-1">
                    <span className="text-muted-foreground">目前餘額</span>
                    <span className={`font-semibold ${balance < (selectedExam?.pointCost ?? 0) ? 'text-red-500' : 'text-green-600'}`}>
                      {balance} 點
                    </span>
                  </div>
                </div>
                {balance < (selectedExam?.pointCost ?? 0) && (
                  <p className="text-sm text-red-500 font-medium">
                    ⚠️ 點數不足，無法開始練習。
                  </p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setPointConfirm({ open: false, settings: null })}>
              取消
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={balance < (selectedExam?.pointCost ?? 0)}
              onClick={() => {
                const s = pointConfirm.settings;
                setPointConfirm({ open: false, settings: null });
                if (s) doStartPractice(s);
              }}
            >
              確認（扣 {selectedExam?.pointCost} 點）
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
