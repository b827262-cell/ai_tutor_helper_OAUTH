/**
 * 智能題庫 - 學生練習介面
 * 功能：題庫列表、練習設定、作答（鍵盤快捷鍵/M標記）、結果詳解、複習錯題、學習紀錄
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  BookOpen, Brain, ChevronLeft, ChevronRight,
  CheckCircle2, XCircle, AlertCircle, Loader2, ArrowLeft,
  RotateCcw, History, Trophy, Flag, RefreshCw, Trash2, BadgeCheck, BarChart2, PlayCircle
} from "lucide-react";

type PracticeView = 'type_select' | 'mc_list' | 'essay_list' | 'essay_questions' | 'setup' | 'practice' | 'essay_practice' | 'result' | 'history' | 'question_stats';

// ==================== 題型入口選擇 ====================
function TypeSelectPage({
  onSelectMC,
  onSelectEssay,
  onHistory,
  essayEnabled,
}: {
  onSelectMC: () => void;
  onSelectEssay: () => void;
  onHistory: () => void;
  essayEnabled: boolean;
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Brain className="w-5 h-5 text-primary" />
            智能題庫練習
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">AI 出題，即時批改，選擇題型開始練習</p>
        </div>
        <Button variant="outline" size="sm" onClick={onHistory}>
          <History className="w-4 h-4 mr-2" />練習記錄
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
        {/* 選擇題區塊 */}
        <Card
          className="cursor-pointer hover:shadow-lg transition-all hover:border-primary/60 border-2 group"
          onClick={onSelectMC}
        >
          <CardContent className="flex flex-col items-center justify-center py-12 gap-4">
            <div className="w-16 h-16 rounded-full bg-blue-100 flex items-center justify-center group-hover:bg-blue-200 transition-colors">
              <CheckCircle2 className="w-8 h-8 text-blue-600" />
            </div>
            <div className="text-center">
              <h3 className="text-xl font-bold text-blue-700">選擇題</h3>
              <p className="text-sm text-muted-foreground mt-1">多項選擇，即時對答和解析</p>
            </div>
            <Badge className="bg-blue-600 text-white">點擊進入</Badge>
          </CardContent>
        </Card>

        {/* 申論題區塊 */}
        {essayEnabled ? (
          <Card
            className="cursor-pointer hover:shadow-lg transition-all hover:border-orange-400/60 border-2 group"
            onClick={onSelectEssay}
          >
            <CardContent className="flex flex-col items-center justify-center py-12 gap-4">
              <div className="w-16 h-16 rounded-full bg-orange-100 flex items-center justify-center group-hover:bg-orange-200 transition-colors">
                <BookOpen className="w-8 h-8 text-orange-600" />
              </div>
              <div className="text-center">
                <h3 className="text-xl font-bold text-orange-700">申論題</h3>
                <p className="text-sm text-muted-foreground mt-1">開放式作答，AI 即時批改評分</p>
              </div>
              <Badge className="bg-orange-500 text-white">點擊進入</Badge>
            </CardContent>
          </Card>
        ) : (
          <Card className="border-2 border-dashed opacity-50">
            <CardContent className="flex flex-col items-center justify-center py-12 gap-4">
              <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center">
                <BookOpen className="w-8 h-8 text-muted-foreground" />
              </div>
              <div className="text-center">
                <h3 className="text-xl font-bold text-muted-foreground">申論題</h3>
                <p className="text-sm text-muted-foreground mt-1">功能尚未開放</p>
              </div>
              <Badge variant="outline">尚未開放</Badge>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

// ==================== 選擇題列表 ====================
function ExamList({
  onSelect,
  onBack,
  onViewStats,
}: {
  onSelect: (exam: any) => void;
  onBack: () => void;
  onViewStats: (exam: any) => void;
}) {
  const [categoryFilter, setCategoryFilter] = useState('');
  const { data: exams = [], isLoading } = trpc.aiStudent.listPublished.useQuery(
    categoryFilter ? { category: categoryFilter } : undefined
  );

  // 只顯示選擇題題庫
  const mcExams = exams.filter((e: any) => {
    const qt: string[] = Array.isArray(e.questionTypes) ? e.questionTypes :
      (typeof e.questionTypes === 'string' ? JSON.parse(e.questionTypes || '[]') : ['multiple_choice']);
    return qt.includes('multiple_choice') || qt.length === 0;
  });

  const categories = [...new Set(mcExams.map((e: any) => e.category).filter(Boolean))];
  const filteredExams = categoryFilter ? mcExams.filter((e: any) => e.category === categoryFilter) : mcExams;
  const difficultyLabel = (d: string) => ({ easy: '簡單', medium: '中等', hard: '困難', mixed: '混合' }[d] || d);
  const difficultyColor = (d: string) => ({
    easy: 'text-green-600', medium: 'text-amber-600', hard: 'text-red-600', mixed: 'text-blue-600'
  }[d] || '');

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2">
            <ArrowLeft className="w-4 h-4 mr-1" />返回
          </Button>
          <div>
            <h2 className="text-xl font-bold flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-blue-600" />
              <span className="text-blue-700">選擇題題庫</span>
            </h2>
          </div>
        </div>
      </div>

      {categories.length > 0 && (
        <div className="flex gap-2 flex-wrap">
          <Button variant={categoryFilter === '' ? 'default' : 'outline'} size="sm" onClick={() => setCategoryFilter('')}>全部</Button>
          {categories.map((cat: string) => (
            <Button key={cat} variant={categoryFilter === cat ? 'default' : 'outline'} size="sm" onClick={() => setCategoryFilter(cat)}>{cat}</Button>
          ))}
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin" /></div>
      ) : filteredExams.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-muted-foreground">
            <BookOpen className="w-12 h-12 mb-3 opacity-30" />
            <p className="font-medium">目前沒有可練習的選擇題題庫</p>
            <p className="text-sm mt-1">請等待管理員發布題庫</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredExams.map((exam: any) => (
<Card key={exam.id} className="hover:shadow-md transition-all hover:border-blue-400/50">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-base leading-snug">{exam.title}</CardTitle>
                  <div className="flex flex-col items-end gap-1 flex-shrink-0">
                    {exam.hasPaid ? (
                      <Badge className="bg-green-100 text-green-700 border-green-200">
                        <BadgeCheck className="w-3 h-3 mr-1" />已購買
                      </Badge>
                    ) : exam.pointCost > 0 ? (
                      <Badge variant="secondary" className="text-amber-700 bg-amber-50">{exam.pointCost} 點</Badge>
                    ) : (
                      <Badge variant="secondary" className="text-green-700 bg-green-50">免費</Badge>
                    )}
                    {exam.practiceCount > 0 && (
                      <span className="text-xs text-muted-foreground">練習 {exam.practiceCount} 次</span>
                    )}
                  </div>
                </div>
                {exam.description && <CardDescription className="text-xs line-clamp-2">{exam.description}</CardDescription>}
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-3 text-sm mb-3">
                  <span className="flex items-center gap-1">
                    <BookOpen className="w-3.5 h-3.5 text-muted-foreground" />
                    {exam.questionCount ?? 0} 題
                  </span>
                  <span className={`font-medium ${difficultyColor(exam.difficulty)}`}>{difficultyLabel(exam.difficulty)}</span>
                  {exam.category && <Badge variant="outline" className="text-xs">{exam.category}</Badge>}
                </div>
                <div className="flex gap-2">
                  <Button className="flex-1" size="sm" onClick={() => onSelect(exam)}>
                    <PlayCircle className="w-3.5 h-3.5 mr-1" />重新作題
                  </Button>
                  <Button className="flex-1" size="sm" variant="outline" onClick={() => onViewStats(exam)}>
                    <BarChart2 className="w-3.5 h-3.5 mr-1" />作答紀錄
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

// ==================== 以題目為單位的作答紀錄 ====================
function QuestionStatsPage({
  exam,
  onBack,
  onPracticeQuestion,
}: {
  exam: any;
  onBack: () => void;
  onPracticeQuestion: (questionId: number) => void;
}) {
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const { data, isLoading } = trpc.aiStudent.getQuestionStats.useQuery({ examId: exam.id });

  const difficultyLabel = (d: string) => ({ easy: '簡單', medium: '中等', hard: '困難' }[d] || d);
  const difficultyColor = (d: string) => ({
    easy: 'text-green-600', medium: 'text-amber-600', hard: 'text-red-600'
  }[d] || 'text-muted-foreground');

  const questions = data?.questions || [];
  const answered = questions.filter((q: any) => q.stats.correctCount + q.stats.wrongCount > 0);
  const mastered = answered.filter((q: any) => q.stats.lastIsCorrect === true);
  const wrong = answered.filter((q: any) => q.stats.lastIsCorrect === false);
  const notAnswered = questions.filter((q: any) => q.stats.correctCount + q.stats.wrongCount === 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2">
          <ArrowLeft className="w-4 h-4 mr-1" />返回
        </Button>
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <BarChart2 className="w-5 h-5 text-blue-600" />
            <span className="text-blue-700">{exam.title}</span>
          </h2>
          <p className="text-sm text-muted-foreground">作答紀錄 · 以題目為單位</p>
        </div>
      </div>

      {/* 統計摘要 */}
      {answered.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          <Card className="text-center p-3">
            <p className="text-2xl font-bold text-green-600">{mastered.length}</p>
            <p className="text-xs text-muted-foreground mt-0.5">已學會</p>
          </Card>
          <Card className="text-center p-3">
            <p className="text-2xl font-bold text-red-500">{wrong.length}</p>
            <p className="text-xs text-muted-foreground mt-0.5">待加強</p>
          </Card>
          <Card className="text-center p-3">
            <p className="text-2xl font-bold text-muted-foreground">{notAnswered.length}</p>
            <p className="text-xs text-muted-foreground mt-0.5">未作答</p>
          </Card>
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin" /></div>
      ) : questions.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-muted-foreground">
            <BookOpen className="w-12 h-12 mb-3 opacity-30" />
            <p className="font-medium">此題庫尚無題目</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {questions.map((q: any, idx: number) => {
            const { stats } = q;
            const total = stats.correctCount + stats.wrongCount;
            const isExpanded = expandedId === q.id;
            const isMastered = total > 0 && stats.lastIsCorrect === true;
            const isWrong = total > 0 && stats.lastIsCorrect === false;
            const options = Array.isArray(q.options) ? q.options : (typeof q.options === 'string' ? JSON.parse(q.options || '[]') : []);

            return (
              <Card key={q.id} className={`transition-all ${
                isMastered ? 'border-green-200 bg-green-50/30' :
                isWrong ? 'border-red-200 bg-red-50/30' : ''
              }`}>
                <CardContent className="pt-3 pb-3">
                  <div className="flex items-start gap-3">
                    <div className="flex-shrink-0 mt-0.5">
                      {isMastered ? (
                        <CheckCircle2 className="w-5 h-5 text-green-500" />
                      ) : isWrong ? (
                        <XCircle className="w-5 h-5 text-red-500" />
                      ) : (
                        <AlertCircle className="w-5 h-5 text-muted-foreground/40" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium line-clamp-2">{idx + 1}. {q.question}</p>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          {total > 0 && (
                            <span className="text-xs text-muted-foreground">
                              {stats.correctCount}/{total} 答對
                            </span>
                          )}
                          <span className={`text-xs font-medium ${difficultyColor(q.difficulty)}`}>{difficultyLabel(q.difficulty)}</span>
                        </div>
                      </div>

                      {/* 展開：顯示選項和解析 */}
                      {isExpanded && (
                        <div className="mt-3 space-y-2">
                          <div className="space-y-1">
                            {options.map((opt: string, oi: number) => {
                              const label = String.fromCharCode(65 + oi);
                              const isCorrect = q.correctAnswer === label;
                              return (
                                <div key={oi} className={`text-sm px-2 py-1 rounded ${
                                  isCorrect ? 'bg-green-100 text-green-800 font-medium' : 'text-muted-foreground'
                                }`}>
                                  {label}. {opt}
                                </div>
                              );
                            })}
                          </div>
                          {q.explanation && (
                            <div className="mt-2 p-2 bg-blue-50 rounded text-sm text-blue-800">
                              <span className="font-medium">解析：</span>{q.explanation}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex items-center gap-2 mt-2">
                        <Button
                          variant="ghost" size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => setExpandedId(isExpanded ? null : q.id)}
                        >
                          {isExpanded ? '收起' : '查看解析'}
                        </Button>
                        {(isWrong || total === 0) && (
                          <Button
                            size="sm"
                            className="h-7 px-3 text-xs bg-blue-600 hover:bg-blue-700"
                            onClick={() => onPracticeQuestion(q.id)}
                          >
                            <PlayCircle className="w-3 h-3 mr-1" />
                            {isWrong ? '繼續練習' : '開始練習'}
                          </Button>
                        )}
                        {isMastered && (
                          <Button
                            size="sm" variant="outline"
                            className="h-7 px-3 text-xs"
                            onClick={() => onPracticeQuestion(q.id)}
                          >
                            <RotateCcw className="w-3 h-3 mr-1" />重新練習
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ==================== 申論題列表 ====================
function EssayExamList({
  onSelect,
  onBack,
}: {
  onSelect: (exam: any) => void;
  onBack: () => void;
}) {
  const [categoryFilter, setCategoryFilter] = useState('');
  const { data: exams = [], isLoading } = trpc.aiStudent.listPublished.useQuery(
    categoryFilter ? { category: categoryFilter } : undefined
  );

  // 只顯示申論題題庫
  const essayExams = exams.filter((e: any) => {
    const qt: string[] = Array.isArray(e.questionTypes) ? e.questionTypes :
      (typeof e.questionTypes === 'string' ? JSON.parse(e.questionTypes || '[]') : []);
    return qt.includes('essay');
  });

  const categories = [...new Set(essayExams.map((e: any) => e.category).filter(Boolean))];
  const filteredExams = categoryFilter ? essayExams.filter((e: any) => e.category === categoryFilter) : essayExams;
  const difficultyLabel = (d: string) => ({ easy: '簡單', medium: '中等', hard: '困難', mixed: '混合' }[d] || d);
  const difficultyColor = (d: string) => ({
    easy: 'text-green-600', medium: 'text-amber-600', hard: 'text-red-600', mixed: 'text-blue-600'
  }[d] || '');

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2">
          <ArrowLeft className="w-4 h-4 mr-1" />返回
        </Button>
        <h2 className="text-xl font-bold flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-orange-600" />
          <span className="text-orange-700">申論題題庫</span>
        </h2>
      </div>

      {categories.length > 0 && (
        <div className="flex gap-2 flex-wrap">
          <Button variant={categoryFilter === '' ? 'default' : 'outline'} size="sm" onClick={() => setCategoryFilter('')}>全部</Button>
          {categories.map((cat: string) => (
            <Button key={cat} variant={categoryFilter === cat ? 'default' : 'outline'} size="sm" onClick={() => setCategoryFilter(cat)}>{cat}</Button>
          ))}
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin" /></div>
      ) : filteredExams.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-muted-foreground">
            <BookOpen className="w-12 h-12 mb-3 opacity-30" />
            <p className="font-medium">目前沒有可練習的申論題題庫</p>
            <p className="text-sm mt-1">請等待管理員發布申論題題庫</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredExams.map((exam: any) => (
            <Card key={exam.id} className="hover:shadow-md transition-all hover:border-orange-400/50 cursor-pointer" onClick={() => onSelect(exam)}>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-base leading-snug">{exam.title}</CardTitle>
                  <div className="flex flex-col items-end gap-1 flex-shrink-0">
                    {exam.hasPaid ? (
                      <Badge className="bg-green-100 text-green-700 border-green-200">
                        <BadgeCheck className="w-3 h-3 mr-1" />已購買
                      </Badge>
                    ) : exam.essayPointCost > 0 ? (
                      <Badge variant="secondary" className="text-orange-700 bg-orange-50">{exam.essayPointCost} 點</Badge>
                    ) : (
                      <Badge variant="secondary" className="text-green-700 bg-green-50">免費</Badge>
                    )}
                    {exam.practiceCount > 0 && (
                      <span className="text-xs text-muted-foreground">練習 {exam.practiceCount} 次</span>
                    )}
                  </div>
                </div>
                {exam.description && <CardDescription className="text-xs line-clamp-2">{exam.description}</CardDescription>}
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-3 text-sm mb-3">
                  <span className="flex items-center gap-1">
                    <BookOpen className="w-3.5 h-3.5 text-muted-foreground" />
                    {exam.questionCount ?? 0} 題
                  </span>
                  <span className={`font-medium ${difficultyColor(exam.difficulty)}`}>{difficultyLabel(exam.difficulty)}</span>
                  {exam.category && <Badge variant="outline" className="text-xs">{exam.category}</Badge>}
                </div>
                <Button className="w-full bg-orange-500 hover:bg-orange-600 text-white" size="sm">開始作答</Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

// ==================== 申論題題目列表 ====================
function EssayQuestionList({
  exam,
  onSelectQuestion,
  onBack,
}: {
  exam: any;
  onSelectQuestion: (question: any) => void;
  onBack: () => void;
}) {
  const { data, isLoading } = trpc.aiStudent.listEssayQuestions.useQuery({ examId: exam.id });
  const difficultyLabel = (d: string) => ({ easy: '簡單', medium: '中等', hard: '困難' }[d] || d);
  const difficultyColor = (d: string) => ({
    easy: 'text-green-600 bg-green-50 border-green-200',
    medium: 'text-amber-600 bg-amber-50 border-amber-200',
    hard: 'text-red-600 bg-red-50 border-red-200',
  }[d] || 'text-muted-foreground bg-muted');

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2">
          <ArrowLeft className="w-4 h-4 mr-1" />返回
        </Button>
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-orange-600" />
            <span className="text-orange-700">{exam.title}</span>
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">選擇一題申論題開始作答，每題各自扣點</p>
        </div>
      </div>

      {data?.essayPointCost && data.essayPointCost > 0 && (
        <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-2.5 flex items-center gap-2 text-sm text-amber-700">
          <span className="text-base">💳</span>
          <span>每題首次作答需扣 <strong>{data.essayPointCost} 點</strong>，付費後可無限次重做不重複扣點</span>
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin" /></div>
      ) : !data?.questions?.length ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-muted-foreground">
            <BookOpen className="w-12 h-12 mb-3 opacity-30" />
            <p className="font-medium">此題庫尚無申論題</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {data.questions.map((q: any, idx: number) => (
            <Card
              key={q.id}
              className="hover:shadow-md transition-all cursor-pointer hover:border-orange-400/60"
              onClick={() => onSelectQuestion(q)}
            >
              <CardContent className="py-4 px-5">
                <div className="flex items-start gap-3">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-orange-100 text-orange-700 flex items-center justify-center text-sm font-bold">
                    {idx + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm leading-relaxed line-clamp-3">{q.question}</p>
                    <div className="flex items-center gap-2 mt-2">
                      <Badge variant="outline" className={`text-xs ${difficultyColor(q.difficulty)}`}>
                        {difficultyLabel(q.difficulty)}
                      </Badge>
                      {q.hasPaid ? (
                        <Badge className="bg-green-100 text-green-700 border-green-200 text-xs">
                          <BadgeCheck className="w-3 h-3 mr-1" />已付費
                        </Badge>
                      ) : q.pointCost > 0 ? (
                        <Badge variant="secondary" className="text-orange-700 bg-orange-50 text-xs">{q.pointCost} 點</Badge>
                      ) : (
                        <Badge variant="secondary" className="text-green-700 bg-green-50 text-xs">免費</Badge>
                      )}
                    </div>
                  </div>
                  <Button size="sm" variant="outline" className="flex-shrink-0 border-orange-300 text-orange-700 hover:bg-orange-50">
                    開始作答
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

// ==================== 申論題單題作答介面 ====================
function EssaySingleSession({
  examId,
  examTitle,
  question,
  attemptId,
  onBack,
}: {
  examId: number;
  examTitle: string;
  question: any;
  attemptId: number;
  onBack: () => void;
}) {
  const [answer, setAnswer] = useState('');
  const [gradingResult, setGradingResult] = useState<{ score: number; feedback: string; modelAnswer: string } | null>(null);
  const [isGrading, setIsGrading] = useState(false);
  const wordCount = answer.length;
  const MAX_WORDS = 5200;

  const gradeMutation = trpc.aiStudent.gradeEssay.useMutation({
    onSuccess: (data) => {
      setGradingResult({ score: data.score, feedback: data.feedback, modelAnswer: data.modelAnswer });
      setIsGrading(false);
    },
    onError: (e) => { toast.error(e.message); setIsGrading(false); },
  });

  const handleGrade = () => {
    if (!answer.trim()) { toast.error('請先輸入作答'); return; }
    setIsGrading(true);
    gradeMutation.mutate({ attemptId, questionId: question.id, userAnswer: answer });
  };

  const difficultyLabel = (d: string) => ({ easy: '簡單', medium: '中等', hard: '困難' }[d] || d);

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2">
          <ArrowLeft className="w-4 h-4 mr-1" />返回題目列表
        </Button>
        <div className="flex-1 min-w-0">
          <p className="text-sm text-muted-foreground truncate">{examTitle}</p>
        </div>
        <Badge variant="outline" className="text-orange-600 border-orange-300">申論題</Badge>
      </div>

      {/* 題目內容 */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-muted-foreground">題目</span>
            <Badge variant="outline" className="text-xs">{difficultyLabel(question?.difficulty)}</Badge>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-base leading-relaxed whitespace-pre-wrap">{question?.question}</p>
        </CardContent>
      </Card>

      {/* 作答區 */}
      {!gradingResult && (
        <Card>
          <CardContent className="pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium">您的作答</label>
              <span className={`text-xs ${wordCount > MAX_WORDS ? 'text-red-500 font-semibold' : 'text-muted-foreground'}`}>
                {wordCount} / {MAX_WORDS} 字
              </span>
            </div>
            <textarea
              className="w-full min-h-[240px] rounded-md border border-input bg-background px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="請輸入您的作答（上限 5,200 字）..."
              value={answer}
              onChange={(e) => {
                if (e.target.value.length <= MAX_WORDS) setAnswer(e.target.value);
              }}
            />
            {wordCount > MAX_WORDS * 0.9 && (
              <p className="text-xs text-amber-600">⚠️ 已接近字數上限，請控制在 {MAX_WORDS} 字以內</p>
            )}
            <Button
              className="w-full bg-orange-500 hover:bg-orange-600 text-white"
              onClick={handleGrade}
              disabled={isGrading || !answer.trim()}
            >
              {isGrading ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />AI 批改中...</> : <><Brain className="w-4 h-4 mr-2" />提交作答，AI 批改</>}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* AI 批改結果 */}
      {gradingResult && (
        <div className="space-y-4">
          <Card className="border-green-200 bg-green-50">
            <CardContent className="py-5">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-semibold text-green-800">🤖 AI 批改結果</span>
                <Badge className="bg-green-600 text-white text-base px-3 py-1">{gradingResult.score} / 10 分</Badge>
              </div>
              <p className="text-sm text-green-900 leading-relaxed whitespace-pre-wrap">{gradingResult.feedback}</p>
              {gradingResult.modelAnswer && (
                <div className="mt-3 pt-3 border-t border-green-200">
                  <p className="text-xs font-medium text-green-700 mb-1.5">📌 參考答案</p>
                  <p className="text-sm text-green-800 leading-relaxed whitespace-pre-wrap">{gradingResult.modelAnswer}</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* 學生作答回顧 */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">您的作答</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-relaxed whitespace-pre-wrap text-muted-foreground">{answer}</p>
            </CardContent>
          </Card>

          <Button variant="outline" className="w-full" onClick={onBack}>
            <ArrowLeft className="w-4 h-4 mr-2" />返回題目列表
          </Button>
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
  onStart: (settings: { questionCount?: number; difficulty: string; retryWrongOnly?: boolean; wrongQuestionIds?: number[] }) => void;
  onBack: () => void;
}) {
  const [settings, setSettings] = useState({
    questionCount: Math.min(20, exam.questionCount || 10),
    difficulty: 'all',
    useAll: true,
  });

  // 取得最近一次的錯題
  const { data: historyData } = trpc.aiStudent.getHistory.useQuery({ examId: exam.id, limit: 1 });
  const lastAttempt = historyData?.attempts?.[0];
  const wrongIds: number[] = lastAttempt
    ? ((lastAttempt as any).answers || []).filter((a: any) => !a.isCorrect).map((a: any) => a.questionId)
    : [];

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
              <p className="text-2xl font-bold text-primary">
                {settings.difficulty === 'easy' ? (exam.pointCostEasy || 0) :
                 settings.difficulty === 'medium' ? (exam.pointCostMedium || 0) :
                 settings.difficulty === 'hard' ? (exam.pointCostHard || 0) :
                 Math.max(exam.pointCostEasy || 0, exam.pointCostMedium || 0, exam.pointCostHard || 0, exam.pointCost || 0) || '免費'}
              </p>
              <p className="text-muted-foreground">選擇難度點數</p>
            </div>
          </div>
          <Separator />
          <div className="space-y-3">
            <div>
              <Label>練習題數</Label>
              <div className="flex items-center gap-3 mt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={settings.useAll} onChange={e => setSettings(s => ({ ...s, useAll: e.target.checked }))} className="w-4 h-4" />
                  <span className="text-sm">全部 {exam.questionCount ?? 0} 題</span>
                </label>
              </div>
              {!settings.useAll && (
                <Select value={String(settings.questionCount)} onValueChange={v => setSettings(s => ({ ...s, questionCount: parseInt(v) }))}>
                  <SelectTrigger className="mt-2"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {[5, 10, 15, 20, 30].filter(n => n <= (exam.questionCount || 0)).map(n => (
                      <SelectItem key={n} value={String(n)}>{n} 題</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            <div>
              <Label>難度選擇</Label>
              <div className="grid grid-cols-4 gap-2 mt-1">
                {[
                  { value: 'all', label: '全部', color: 'bg-gray-100 text-gray-700 border-gray-300', activeColor: 'bg-gray-700 text-white border-gray-700', points: Math.max(exam.pointCostEasy || 0, exam.pointCostMedium || 0, exam.pointCostHard || 0, exam.pointCost || 0) },
                  { value: 'easy', label: '簡單', color: 'bg-green-50 text-green-700 border-green-300', activeColor: 'bg-green-600 text-white border-green-600', points: exam.pointCostEasy || 0 },
                  { value: 'medium', label: '中等', color: 'bg-amber-50 text-amber-700 border-amber-300', activeColor: 'bg-amber-500 text-white border-amber-500', points: exam.pointCostMedium || 0 },
                  { value: 'hard', label: '困難', color: 'bg-red-50 text-red-700 border-red-300', activeColor: 'bg-red-600 text-white border-red-600', points: exam.pointCostHard || 0 },
                ].map(opt => (
                  <button key={opt.value} type="button"
                    onClick={() => setSettings(s => ({ ...s, difficulty: opt.value }))}
                    className={`rounded-lg border p-2 text-center transition-all ${
                      settings.difficulty === opt.value ? opt.activeColor : opt.color
                    }`}>
                    <p className="text-sm font-medium">{opt.label}</p>
                    <p className="text-xs mt-0.5 opacity-80">{opt.points ? `${opt.points}點` : '免費'}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <Button className="w-full" size="lg" onClick={() => onStart({ questionCount: settings.useAll ? undefined : settings.questionCount, difficulty: settings.difficulty })}>
            <Brain className="w-4 h-4 mr-2" />開始練習
          </Button>

          {/* 複習錯題按鈕 */}
          {wrongIds.length > 0 && (
            <Button variant="outline" className="w-full border-red-300 text-red-600 hover:bg-red-50" onClick={() => onStart({ retryWrongOnly: true, wrongQuestionIds: wrongIds, difficulty: 'all' })}>
              <RefreshCw className="w-4 h-4 mr-2" />複習上次錯題（{wrongIds.length} 題）
            </Button>
          )}
        </CardContent>
      </Card>

      {/* 鍵盤提示 */}
      <div className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground space-y-1">
        <p className="font-medium text-foreground mb-1.5">⌨️ 作答快捷鍵</p>
        <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
          <span><kbd className="bg-background border rounded px-1">1</kbd>–<kbd className="bg-background border rounded px-1">4</kbd> 選擇 A–D</span>
          <span><kbd className="bg-background border rounded px-1">←</kbd><kbd className="bg-background border rounded px-1">→</kbd> 切換題目</span>
          <span><kbd className="bg-background border rounded px-1">M</kbd> 標記/取消標記</span>
          <span><kbd className="bg-background border rounded px-1">Enter</kbd> 交卷確認</span>
        </div>
      </div>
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
  onSubmit: (result: any) => void;
}) {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [marked, setMarked] = useState<Set<number>>(new Set()); // M 標記的題目索引
  const [showConfirm, setShowConfirm] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const submitMutation = trpc.aiStudent.submitAnswers.useMutation({
    onSuccess: (data) => onSubmit(data),
    onError: (e) => toast.error(e.message),
  });

  const currentQ = questions[currentIdx];
  const answeredCount = Object.keys(answers).length;
  const progress = (answeredCount / questions.length) * 100;
  const unansweredCount = questions.length - answeredCount;

  const handleAnswer = useCallback((questionId: number, answer: string) => {
    setAnswers(prev => {
      const next = { ...prev, [questionId]: answer };
      return next;
    });
    // 自動跳到下一題（若未到最後一題）
    if (currentIdx < questions.length - 1) {
      setTimeout(() => setCurrentIdx(i => i + 1), 250);
    }
  }, [currentIdx, questions.length]);

  const toggleMark = useCallback((idx: number) => {
    setMarked(prev => {
      const next = new Set(prev);
      if (next.has(idx)) { next.delete(idx); toast('已取消標記'); }
      else { next.add(idx); toast('已標記此題，可稍後回來作答'); }
      return next;
    });
  }, []);

  const handleSubmit = () => {
    const answerList = questions.map(q => ({
      questionId: q.id,
      userAnswer: answers[q.id] || 'X',
    }));
    submitMutation.mutate({ attemptId, answers: answerList });
    setShowConfirm(false);
  };

  // 鍵盤快捷鍵
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      // 避免在 input/textarea 中觸發
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      // 避免對話框開啟時觸發
      if (showConfirm) return;

      const optionKeys = Object.keys(currentQ?.options || {}).sort();

      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        setCurrentIdx(i => Math.max(0, i - 1));
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        setCurrentIdx(i => Math.min(questions.length - 1, i + 1));
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleMark(currentIdx);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        setShowConfirm(true);
      } else if (e.key >= '1' && e.key <= '9') {
        const idx = parseInt(e.key) - 1;
        if (idx < optionKeys.length) {
          e.preventDefault();
          handleAnswer(currentQ.id, optionKeys[idx]);
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [currentIdx, currentQ, questions.length, showConfirm, handleAnswer, toggleMark]);

  return (
    <div ref={containerRef} className="max-w-2xl mx-auto space-y-4" tabIndex={-1}>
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
        {questions.map((q, idx) => {
          const isAnswered = !!answers[q.id];
          const isMarked = marked.has(idx);
          const isCurrent = idx === currentIdx;
          return (
            <button
              key={q.id}
              onClick={() => setCurrentIdx(idx)}
              title={isMarked ? '已標記（M）' : isAnswered ? '已作答' : '未作答'}
              className={`relative w-8 h-8 text-xs rounded-md font-medium transition-colors ${
                isCurrent
                  ? 'bg-primary text-primary-foreground ring-2 ring-primary ring-offset-1'
                  : isMarked
                  ? 'bg-amber-100 text-amber-700 border-2 border-amber-400'
                  : isAnswered
                  ? 'bg-green-100 text-green-700 border border-green-300'
                  : 'bg-muted text-muted-foreground hover:bg-accent'
              }`}
            >
              {idx + 1}
              {isMarked && <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-amber-500 rounded-full border border-white" />}
            </button>
          );
        })}
      </div>

      {/* 圖例說明 */}
      <div className="flex items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-green-100 border border-green-300 inline-block" />已作答</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-100 border-2 border-amber-400 inline-block" />已標記</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-muted inline-block" />未作答</span>
      </div>

      {/* 當前題目 */}
      <Card className={marked.has(currentIdx) ? 'border-amber-400 border-2' : ''}>
        <CardContent className="pt-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-muted-foreground">第 {currentIdx + 1} 題</span>
              <Badge variant="outline" className="text-xs">
                {{ easy: '簡單', medium: '中等', hard: '困難' }[currentQ?.difficulty] || currentQ?.difficulty}
              </Badge>
            </div>
            <button
              onClick={() => toggleMark(currentIdx)}
              className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md transition-colors ${
                marked.has(currentIdx)
                  ? 'bg-amber-100 text-amber-700 border border-amber-400'
                  : 'text-muted-foreground hover:bg-muted'
              }`}
              title="按 M 鍵標記"
            >
              <Flag className="w-3 h-3" />
              {marked.has(currentIdx) ? '已標記' : '標記(M)'}
            </button>
          </div>
          <p className="text-base font-medium mb-4 leading-relaxed">{currentQ?.question}</p>
          <div className="space-y-2">
            {currentQ?.options && Object.entries(currentQ.options as Record<string, string>)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([k, v], optIdx) => (
                <button
                  key={k}
                  onClick={() => handleAnswer(currentQ.id, k)}
                  className={`w-full text-left p-3 rounded-lg border-2 transition-all text-sm ${
                    answers[currentQ.id] === k
                      ? 'border-primary bg-primary/10 font-medium'
                      : 'border-border hover:border-primary/50 hover:bg-accent/50'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <span className="font-bold bg-muted rounded px-1.5 py-0.5 text-xs min-w-[1.5rem] text-center">{optIdx + 1}</span>
                    <span className="font-bold">{k}.</span>
                    {v}
                  </span>
                </button>
              ))}
          </div>
        </CardContent>
      </Card>

      {/* 導覽按鈕 */}
      <div className="flex items-center justify-between">
        <Button variant="outline" onClick={() => setCurrentIdx(i => Math.max(0, i - 1))} disabled={currentIdx === 0}>
          <ChevronLeft className="w-4 h-4 mr-1" />上一題
        </Button>
        <div className="text-xs text-muted-foreground text-center">
          {marked.size > 0 && <span className="text-amber-600 font-medium">{marked.size} 題已標記</span>}
        </div>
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

      {/* 快速交卷按鈕（任何題目都可以交卷） */}
      {currentIdx < questions.length - 1 && (
        <div className="flex justify-end">
          <Button variant="ghost" size="sm" onClick={() => setShowConfirm(true)} className="text-muted-foreground">
            <Trophy className="w-3.5 h-3.5 mr-1" />提前交卷
          </Button>
        </div>
      )}

      {/* 交卷確認 */}
      <Dialog open={showConfirm} onOpenChange={setShowConfirm}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>確認交卷</DialogTitle></DialogHeader>
          <div className="py-2 space-y-2">
            <p className="text-sm">已作答：<span className="font-bold text-green-600">{answeredCount} 題</span></p>
            {unansweredCount > 0 && (
              <p className="text-sm text-amber-600 flex items-center gap-1">
                <AlertCircle className="w-4 h-4" />尚有 {unansweredCount} 題未作答（將計為錯誤）
              </p>
            )}
            {marked.size > 0 && (
              <p className="text-sm text-amber-600 flex items-center gap-1">
                <Flag className="w-4 h-4" />{marked.size} 題已標記（尚未確認）
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowConfirm(false)}>繼續作答</Button>
            <Button onClick={handleSubmit} disabled={submitMutation.isPending}>
              {submitMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}確認交卷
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
  examId,
  onRetry,
  onRetryWrong,
  onBack,
}: {
  result: any;
  examId: number;
  onRetry: () => void;
  onRetryWrong: (wrongIds: number[]) => void;
  onBack: () => void;
}) {
  const [showDetail, setShowDetail] = useState(true);
  const percentage = result.percentage ?? Math.round(((result.correctCount ?? 0) / (result.totalQuestions ?? 1)) * 100);

  const gradeInfo = percentage >= 80
    ? { label: '優秀', color: 'text-green-600', bg: 'bg-green-50', icon: '🎉' }
    : percentage >= 60
    ? { label: '及格', color: 'text-amber-600', bg: 'bg-amber-50', icon: '👍' }
    : { label: '需加強', color: 'text-red-600', bg: 'bg-red-50', icon: '💪' };

  const wrongAnswers = (result.answers || []).filter((a: any) => !a.isCorrect);
  const wrongIds = wrongAnswers.map((a: any) => a.questionId);

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* 成績卡 */}
      <Card className={gradeInfo.bg}>
        <CardContent className="py-6 text-center">
          <p className="text-5xl mb-2">{gradeInfo.icon}</p>
          <p className={`text-4xl font-bold ${gradeInfo.color}`}>{percentage}%</p>
          <p className={`text-lg font-medium mt-1 ${gradeInfo.color}`}>{gradeInfo.label}</p>
          <p className="text-muted-foreground mt-2 text-sm">答對 {result.correctCount ?? 0} 題 / 共 {result.totalQuestions ?? 0} 題</p>
        </CardContent>
      </Card>

      {/* 統計 */}
      <div className="grid grid-cols-3 gap-3">
        <Card className="text-center p-3">
          <p className="text-2xl font-bold text-green-600">{result.correctCount ?? 0}</p>
          <p className="text-xs text-muted-foreground">答對</p>
        </Card>
        <Card className="text-center p-3">
          <p className="text-2xl font-bold text-red-500">{(result.totalQuestions ?? 0) - (result.correctCount ?? 0)}</p>
          <p className="text-xs text-muted-foreground">答錯</p>
        </Card>
        <Card className="text-center p-3">
          <p className="text-2xl font-bold text-primary">{result.totalQuestions ?? 0}</p>
          <p className="text-xs text-muted-foreground">總題數</p>
        </Card>
      </div>

      {/* 操作按鈕 */}
      <div className="flex gap-2 flex-wrap">
        <Button variant="outline" onClick={onBack} className="flex-1">
          <ArrowLeft className="w-4 h-4 mr-2" />返回列表
        </Button>
        <Button variant="outline" onClick={onRetry} className="flex-1">
          <RotateCcw className="w-4 h-4 mr-2" />再練一次
        </Button>
        {wrongIds.length > 0 && (
          <Button onClick={() => onRetryWrong(wrongIds)} className="flex-1 border-red-300 bg-red-50 text-red-700 hover:bg-red-100">
            <RefreshCw className="w-4 h-4 mr-2" />複習錯題（{wrongIds.length} 題）
          </Button>
        )}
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
                        {Object.entries(a.options as Record<string, string>).sort(([x], [y]) => x.localeCompare(y)).map(([k, v]) => (
                          <p key={k} className={`text-xs ${
                            k === a.correctAnswer ? 'text-green-700 font-medium' :
                            k === a.userAnswer && !a.isCorrect ? 'text-red-600 line-through' :
                            'text-muted-foreground'
                          }`}>
                            {k === a.correctAnswer ? '✓ ' : k === a.userAnswer && !a.isCorrect ? '✗ ' : '  '}{k}. {v as string}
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
                      <p className="text-xs text-blue-700 mt-1.5 bg-blue-50 rounded px-2 py-1.5 border-l-2 border-blue-400">
                        💡 {a.explanation}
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

// ==================== 申論題作答介面 ====================
function EssayPracticeSession({
  examId,
  examTitle,
  questions,
  attemptId,
  onBack,
}: {
  examId: number;
  examTitle: string;
  questions: any[];
  attemptId: number;
  onBack: () => void;
}) {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [gradingResults, setGradingResults] = useState<Record<number, { score: number; feedback: string; modelAnswer: string }>>({});
  const [isGrading, setIsGrading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const gradeMutation = trpc.aiStudent.gradeEssay.useMutation({
    onSuccess: (data) => {
      setGradingResults(prev => ({ ...prev, [data.questionId]: { score: data.score, feedback: data.feedback, modelAnswer: data.modelAnswer } }));
      setIsGrading(false);
    },
    onError: (e) => { toast.error(e.message); setIsGrading(false); },
  });

  const currentQ = questions[currentIdx];
  const currentAnswer = answers[currentQ?.id] || '';
  const currentResult = gradingResults[currentQ?.id];
  const answeredCount = Object.keys(answers).filter(k => answers[Number(k)].trim()).length;

  const handleGrade = () => {
    if (!currentAnswer.trim()) { toast.error('請先輸入作答'); return; }
    setIsGrading(true);
    gradeMutation.mutate({
      attemptId,
      questionId: currentQ.id,
      userAnswer: currentAnswer,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2">
          <ArrowLeft className="w-4 h-4 mr-1" />返回列表
        </Button>
        <div className="text-sm text-muted-foreground">
          {answeredCount} / {questions.length} 題已作答
        </div>
      </div>

      <div className="flex items-center gap-2 mb-2">
        <h2 className="text-lg font-semibold flex-1 truncate">{examTitle}</h2>
        <Badge variant="outline" className="text-orange-600 border-orange-300">申論題</Badge>
      </div>

      {/* 題目導航 */}
      <div className="flex gap-1.5 flex-wrap">
        {questions.map((q: any, i: number) => (
          <button
            key={q.id}
            onClick={() => setCurrentIdx(i)}
            className={`w-8 h-8 rounded text-xs font-medium transition-colors ${
              i === currentIdx ? 'bg-primary text-primary-foreground' :
              gradingResults[q.id] ? 'bg-green-100 text-green-700 border border-green-300' :
              answers[q.id]?.trim() ? 'bg-amber-100 text-amber-700 border border-amber-300' :
              'bg-muted text-muted-foreground border'
            }`}
          >
            {i + 1}
          </button>
        ))}
      </div>

      {/* 題目內容 */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-muted-foreground">第 {currentIdx + 1} 題</span>
            <Badge variant="outline" className="text-xs">{currentQ?.difficulty === 'easy' ? '簡單' : currentQ?.difficulty === 'medium' ? '中等' : '困難'}</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-base leading-relaxed whitespace-pre-wrap">{currentQ?.question}</p>

          {/* 作答區 */}
          <div>
            <label className="text-sm font-medium text-muted-foreground mb-1.5 block">您的作答</label>
            <textarea
              className="w-full min-h-[160px] rounded-md border border-input bg-background px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="請輸入您的作答..."
              value={currentAnswer}
              onChange={(e) => setAnswers(prev => ({ ...prev, [currentQ.id]: e.target.value }))}
              disabled={!!currentResult}
            />
          </div>

          {/* AI 批改結果 */}
          {currentResult && (
            <div className="rounded-lg border border-green-200 bg-green-50 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-green-800">🤖 AI 批改結果</span>
                <Badge className="bg-green-600 text-white">{currentResult.score} 分</Badge>
              </div>
              <p className="text-sm text-green-900 leading-relaxed">{currentResult.feedback}</p>
              {currentResult.modelAnswer && (
                <div className="mt-2 pt-2 border-t border-green-200">
                  <p className="text-xs font-medium text-green-700 mb-1">參考答案</p>
                  <p className="text-sm text-green-800 leading-relaxed whitespace-pre-wrap">{currentResult.modelAnswer}</p>
                </div>
              )}
            </div>
          )}

          {/* 操作按鈕 */}
          <div className="flex items-center justify-between pt-1">
            <Button variant="outline" size="sm" onClick={() => setCurrentIdx(i => Math.max(0, i - 1))} disabled={currentIdx === 0}>
              <ChevronLeft className="w-4 h-4" />上一題
            </Button>
            <div className="flex gap-2">
              {!currentResult && (
                <Button size="sm" onClick={handleGrade} disabled={isGrading || !currentAnswer.trim()}>
                  {isGrading ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
                  {isGrading ? 'AI 批改中...' : '提交作答'}
                </Button>
              )}
              {currentResult && currentIdx < questions.length - 1 && (
                <Button size="sm" onClick={() => setCurrentIdx(i => i + 1)}>
                  下一題 <ChevronRight className="w-4 h-4" />
                </Button>
              )}
            </div>
            <Button variant="outline" size="sm" onClick={() => setCurrentIdx(i => Math.min(questions.length - 1, i + 1))} disabled={currentIdx === questions.length - 1}>
              下一題 <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// ==================== 練習歷史 ====================
function PracticeHistory({ onBack, onRetryWrong }: { onBack: () => void; onRetryWrong: (examId: number, wrongIds: number[]) => void }) {
  const utils = trpc.useUtils();
  const [activeTab, setActiveTab] = useState<'mc' | 'essay'>('mc');

  // 選擇題歷史
  const { data: mcData, isLoading: mcLoading } = trpc.aiStudent.getHistory.useQuery();
  const mcAttempts = mcData?.attempts || [];
  const [mcSelected, setMcSelected] = useState<Set<number>>(new Set());
  const [mcDeleteConfirm, setMcDeleteConfirm] = useState(false);

  // 申論題歷史
  const { data: essayData, isLoading: essayLoading } = trpc.aiStudent.getEssayHistory.useQuery();
  const essayAttempts = essayData?.attempts || [];
  const [expandedEssay, setExpandedEssay] = useState<number | null>(null);
  const [essaySelected, setEssaySelected] = useState<Set<number>>(new Set());
  const [essayDeleteConfirm, setEssayDeleteConfirm] = useState(false);

  const deleteMcMutation = trpc.aiStudent.deleteAttempts.useMutation({
    onSuccess: (res) => {
      toast.success(`已刪除 ${res.deletedCount} 筆練習記錄`);
      setMcSelected(new Set());
      setMcDeleteConfirm(false);
      utils.aiStudent.getHistory.invalidate();
    },
    onError: () => toast.error('刪除失敗，請稍後再試'),
  });
  const deleteEssayMutation = trpc.aiStudent.deleteAttempts.useMutation({
    onSuccess: (res) => {
      toast.success(`已刪除 ${res.deletedCount} 筆申論題記錄`);
      setEssaySelected(new Set());
      setEssayDeleteConfirm(false);
      utils.aiStudent.getEssayHistory.invalidate();
    },
    onError: () => toast.error('刪除失敗，請稍後再試'),
  });

  const toggleMcSelect = (id: number) => setMcSelected(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleMcAll = () => mcSelected.size === mcAttempts.length ? setMcSelected(new Set()) : setMcSelected(new Set(mcAttempts.map((a: any) => a.id)));
  const toggleEssaySelect = (id: number) => setEssaySelected(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleEssayAll = () => essaySelected.size === essayAttempts.length ? setEssaySelected(new Set()) : setEssaySelected(new Set(essayAttempts.map((a: any) => a.id)));

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2">
          <ArrowLeft className="w-4 h-4 mr-1" />返回列表
        </Button>
        <h2 className="text-lg font-semibold flex-1">練習記錄</h2>
        {activeTab === 'mc' && mcSelected.size > 0 && (
          <Button variant="destructive" size="sm" onClick={() => setMcDeleteConfirm(true)}>
            <Trash2 className="w-4 h-4 mr-1" />刪除選取 ({mcSelected.size})
          </Button>
        )}
        {activeTab === 'essay' && essaySelected.size > 0 && (
          <Button variant="destructive" size="sm" onClick={() => setEssayDeleteConfirm(true)}>
            <Trash2 className="w-4 h-4 mr-1" />刪除選取 ({essaySelected.size})
          </Button>
        )}
      </div>

      {/* 分頁切換 */}
      <div className="flex gap-1 border-b border-border">
        <button
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'mc' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
          onClick={() => setActiveTab('mc')}
        >
          ✅ 選擇題
          {mcAttempts.length > 0 && <span className="ml-1.5 text-xs bg-muted px-1.5 py-0.5 rounded-full">{mcAttempts.length}</span>}
        </button>
        <button
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'essay' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
          onClick={() => setActiveTab('essay')}
        >
          📝 申論題
          {essayAttempts.length > 0 && <span className="ml-1.5 text-xs bg-muted px-1.5 py-0.5 rounded-full">{essayAttempts.length}</span>}
        </button>
      </div>

      {/* 選擇題分頁 */}
      {activeTab === 'mc' && (
        mcLoading ? (
          <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin" /></div>
        ) : mcAttempts.length === 0 ? (
          <Card><CardContent className="flex flex-col items-center justify-center py-12 text-muted-foreground">
            <History className="w-12 h-12 mb-3 opacity-30" /><p>尚無選擇題練習記錄</p>
          </CardContent></Card>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center gap-2 px-1 pb-1">
              <Checkbox checked={mcSelected.size === mcAttempts.length && mcAttempts.length > 0} onCheckedChange={toggleMcAll} id="mc-select-all" />
              <label htmlFor="mc-select-all" className="text-sm text-muted-foreground cursor-pointer">
                {mcSelected.size === mcAttempts.length && mcAttempts.length > 0 ? '取消全選' : '全選'}
              </label>
            </div>
            {mcAttempts.map((a: any) => {
              const pct = a.totalQuestions > 0 ? Math.round((a.correctCount / a.totalQuestions) * 100) : 0;
              const wrongIds = (a.answers || []).filter((ans: any) => !ans.isCorrect).map((ans: any) => ans.questionId);
              const isSelected = mcSelected.has(a.id);
              return (
                <Card key={a.id} className={`p-4 transition-colors ${isSelected ? 'border-primary/60 bg-primary/5' : ''}`}>
                  <div className="flex items-center gap-3">
                    <Checkbox checked={isSelected} onCheckedChange={() => toggleMcSelect(a.id)} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-sm">{a.examTitle || '未知題庫'}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {a.submittedAt ? new Date(a.submittedAt).toLocaleString('zh-TW') : ''}
                            {a.examCategory && ` · ${a.examCategory}`}
                            {a.pointsSpent > 0 && <span className="ml-1 text-amber-600">· 消耗 {a.pointsSpent} 點</span>}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {wrongIds.length > 0 && (
                            <Button variant="outline" size="sm" className="text-xs text-red-600 border-red-200 hover:bg-red-50"
                              onClick={() => onRetryWrong(a.examId, wrongIds)}>
                              <RefreshCw className="w-3 h-3 mr-1" />複習錯題
                            </Button>
                          )}
                          <div className="text-right flex-shrink-0">
                            <p className={`text-lg font-bold ${pct >= 80 ? 'text-green-600' : pct >= 60 ? 'text-amber-600' : 'text-red-500'}`}>{pct}%</p>
                            <p className="text-xs text-muted-foreground">{a.correctCount}/{a.totalQuestions}</p>
                          </div>
                        </div>
                      </div>
                      <Progress value={pct} className="h-1.5 mt-2" />
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )
      )}

      {/* 申論題分頁 */}
      {activeTab === 'essay' && (
        essayLoading ? (
          <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin" /></div>
        ) : essayAttempts.length === 0 ? (
          <Card><CardContent className="flex flex-col items-center justify-center py-12 text-muted-foreground">
            <History className="w-12 h-12 mb-3 opacity-30" /><p>尚無申論題作答記錄</p>
          </CardContent></Card>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center gap-2 px-1 pb-1">
              <Checkbox checked={essaySelected.size === essayAttempts.length && essayAttempts.length > 0} onCheckedChange={toggleEssayAll} id="essay-select-all" />
              <label htmlFor="essay-select-all" className="text-sm text-muted-foreground cursor-pointer">
                {essaySelected.size === essayAttempts.length && essayAttempts.length > 0 ? '取消全選' : '全選'}
              </label>
            </div>
            {essayAttempts.map((a: any) => {
              const ans = Array.isArray(a.answers) ? a.answers[0] : null;
              const score = ans?.score ?? a.score ?? 0;
              const isSelected = essaySelected.has(a.id);
              const isExpanded = expandedEssay === a.id;
              return (
                <Card key={a.id} className={`transition-colors ${isSelected ? 'border-primary/60 bg-primary/5' : ''}`}>
                  <div className="p-4">
                    <div className="flex items-start gap-3">
                      <Checkbox checked={isSelected} onCheckedChange={() => toggleEssaySelect(a.id)} className="mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-4">
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-sm">{a.examTitle || '未知題庫'}</p>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              {a.submittedAt ? new Date(a.submittedAt).toLocaleString('zh-TW') : ''}
                              {a.examCategory && ` · ${a.examCategory}`}
                              {a.pointsSpent > 0 && <span className="ml-1 text-amber-600">· 消耗 {a.pointsSpent} 點</span>}
                            </p>
                            {ans?.questionText && (
                              <p className="text-xs text-muted-foreground mt-1 line-clamp-2">📌 {ans.questionText}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            <div className="text-right">
                              <p className={`text-lg font-bold ${score >= 8 ? 'text-green-600' : score >= 6 ? 'text-amber-600' : 'text-red-500'}`}>{score}/10</p>
                              <p className="text-xs text-muted-foreground">申論題</p>
                            </div>
                            <Button variant="ghost" size="sm" className="h-7 px-2"
                              onClick={() => setExpandedEssay(isExpanded ? null : a.id)}>
                              {isExpanded ? '收起' : '查看解析'}
                            </Button>
                          </div>
                        </div>
                      </div>
                    </div>
                    {/* 展開批改解析 */}
                    {isExpanded && ans && (
                      <div className="mt-4 ml-7 space-y-3 border-t border-border pt-3">
                        <div>
                          <p className="text-xs font-semibold text-muted-foreground mb-1">📝 我的作答</p>
                          <div className="text-sm bg-muted/50 rounded-md p-3 whitespace-pre-wrap">{ans.userAnswer}</div>
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-muted-foreground mb-1">🤖 AI 批改意見</p>
                          <div className="text-sm bg-blue-50 dark:bg-blue-950/30 rounded-md p-3 whitespace-pre-wrap text-blue-900 dark:text-blue-100">{ans.feedback}</div>
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-muted-foreground mb-1">✨ 參考答案</p>
                          <div className="text-sm bg-green-50 dark:bg-green-950/30 rounded-md p-3 whitespace-pre-wrap text-green-900 dark:text-green-100">{ans.modelAnswer}</div>
                        </div>
                      </div>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )
      )}

      {/* 選擇題刪除確認 */}
      <AlertDialog open={mcDeleteConfirm} onOpenChange={setMcDeleteConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>確認刪除</AlertDialogTitle>
            <AlertDialogDescription>確定要刪除選取的 {mcSelected.size} 筆選擇題練習記錄？此操作無法復原。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteMcMutation.mutate({ attemptIds: Array.from(mcSelected) })}>
              {deleteMcMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : '確定刪除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 申論題刪除確認 */}
      <AlertDialog open={essayDeleteConfirm} onOpenChange={setEssayDeleteConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>確認刪除</AlertDialogTitle>
            <AlertDialogDescription>確定要刪除選取的 {essaySelected.size} 筆申論題作答記錄？此操作無法復原。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteEssayMutation.mutate({ attemptIds: Array.from(essaySelected) })}>
              {deleteEssayMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : '確定刪除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ==================== 主頁面 ====================
export default function AiQuestionPractice() {
  const [view, setView] = useState<PracticeView>('type_select');
  const [selectedExam, setSelectedExam] = useState<any | null>(null);
  const [practiceData, setPracticeData] = useState<{
    attemptId: number;
    examTitle: string;
    questions: any[];
  } | null>(null);
  const [essayPracticeData, setEssayPracticeData] = useState<{
    examId: number;
    examTitle: string;
    questions: any[];
    attemptId: number;
  } | null>(null);
  // 申論題單題作答狀態
  const [essaySingleData, setEssaySingleData] = useState<{
    examId: number;
    examTitle: string;
    question: any;
    attemptId: number;
  } | null>(null);
  // 申論題單題扣點確認
  const [essayQuestionConfirm, setEssayQuestionConfirm] = useState<{
    open: boolean;
    exam: any;
    question: any;
  } | null>(null);
  const [resultData, setResultData] = useState<any | null>(null);

  // 功能開關：申論批改
  const { data: featureData } = trpc.featureToggles.getAll.useQuery(undefined, {
    staleTime: 60000,
  });
  const essayEnabled = featureData?.toggles?.essay_grading === true;

  // 扣點確認對話框狀態
  const [pointConfirm, setPointConfirm] = useState<{
    open: boolean;
    alreadyPaid: boolean;
    practiceType: 'multiple_choice' | 'essay';
    settings: { questionCount?: number; difficulty: string; retryWrongOnly?: boolean; wrongQuestionIds?: number[] } | null;
  }>({ open: false, alreadyPaid: false, practiceType: 'multiple_choice', settings: null });

  const { data: balanceData, refetch: refetchBalance } = trpc.credits.getBalance.useQuery();
  const balance = balanceData?.balance ?? 0;
  const utils = trpc.useUtils();

  const startMutation = trpc.aiStudent.startPractice.useMutation({
    onSuccess: (data) => {
      if (data.pointsSpent > 0) {
        toast.success(`已扣除 ${data.pointsSpent} 點，開始練習！`);
        refetchBalance();
      }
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
    // 直接開始練習，使用題庫全部題數和混合難度
    // 使用 exam.hasPaid（後端已回傳）判斷是否已購買，避免非同步查詢時序問題
    if (exam.pointCost > 0 && !exam.hasPaid) {
      setPointConfirm({ open: true, alreadyPaid: false, practiceType: 'multiple_choice', settings: { difficulty: 'all' } });
    } else {
      startMutation.mutate({
        examId: exam.id,
        difficulty: 'all',
        practiceType: 'multiple_choice',
      });
    }
  };

  const startEssayMutation = trpc.aiStudent.startPractice.useMutation({
    onSuccess: (data) => {
      if (data.pointsSpent > 0) {
        toast.success(`已扣除 ${data.pointsSpent} 點，開始申論練習！`);
        refetchBalance();
      }
      setEssayPracticeData({
        examId: selectedExam!.id,
        examTitle: data.examTitle,
        questions: data.questions,
        attemptId: data.attemptId,
      });
      setView('essay_practice');
    },
    onError: (e) => toast.error(e.message),
  });

  // 申論題單題開始作答
  const startEssayQuestionMutation = trpc.aiStudent.startEssayQuestion.useMutation({
    onSuccess: (data) => {
      if (data.pointsSpent > 0) {
        toast.success(`已扣除 ${data.pointsSpent} 點，開始作答！`);
        refetchBalance();
      }
      setEssaySingleData({
        examId: essayQuestionConfirm?.exam?.id || selectedExam?.id,
        examTitle: data.examTitle,
        question: data.question,
        attemptId: data.attemptId,
      });
      setEssayQuestionConfirm(null);
      setView('essay_practice');
    },
    onError: (e) => { toast.error(e.message); setEssayQuestionConfirm(null); },
  });

  const handleSelectEssay = (exam: any) => {
    setSelectedExam(exam);
    // 進入申論題題目列表（不再直接開始全部作答）
    setView('essay_questions');
  };

  const handleSelectEssayQuestion = (exam: any, question: any) => {
    // 單題確認扣點
    if (question.pointCost > 0 && !question.hasPaid) {
      setEssayQuestionConfirm({ open: true, exam, question });
    } else {
      // 免費或已付費，直接開始
      startEssayQuestionMutation.mutate({ examId: exam.id, questionId: question.id });
    }
  };

  const doStartPractice = (settings: { questionCount?: number; difficulty: string; retryWrongOnly?: boolean; wrongQuestionIds?: number[] }) => {
    if (!selectedExam) return;
    startMutation.mutate({
      examId: selectedExam.id,
      questionCount: settings.questionCount,
      difficulty: settings.difficulty as any,
      retryWrongOnly: settings.retryWrongOnly,
      wrongQuestionIds: settings.wrongQuestionIds,
      practiceType: 'multiple_choice',
    });
  };

  const handleStartPractice = (settings: { questionCount?: number; difficulty: string; retryWrongOnly?: boolean; wrongQuestionIds?: number[] }) => {
    if (!selectedExam) return;
    // 若有點數費用且尚未付費，先顯示確認對話框
    if (selectedExam.pointCost > 0 && !selectedExam.hasPaid) {
      setPointConfirm({ open: true, alreadyPaid: false, practiceType: 'multiple_choice', settings });
    } else {
      doStartPractice(settings);
    }
  };

  const handleRetryWrongFromHistory = (examId: number, wrongIds: number[]) => {
    // 從歷史紀錄複習錯題，需先找到對應題庫
    setView('type_select');
    // 直接呼叫 startPractice（已付費題庫不扣點）
    startMutation.mutate({
      examId,
      retryWrongOnly: true,
      wrongQuestionIds: wrongIds,
      difficulty: 'all',
    });
  };

  const handleSubmitResult = (result: any) => {
    setResultData(result);
    setView('result');
    // 練習完成後即時更新已購買狀態（hasPaid）和練習次數
    utils.aiStudent.listPublished.invalidate();
  };

  const handleRetry = () => {
    // 重新練習：直接重新開始
    if (selectedExam) {
      startMutation.mutate({
        examId: selectedExam.id,
        difficulty: 'all',
        practiceType: 'multiple_choice',
      });
    }
    setPracticeData(null);
    setResultData(null);
  };

  const handleRetryWrong = (wrongIds: number[]) => {
    if (!selectedExam) return;
    doStartPractice({ retryWrongOnly: true, wrongQuestionIds: wrongIds, difficulty: 'all' });
    setPracticeData(null);
    setResultData(null);
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto py-6 px-4 max-w-4xl">
        {(startMutation.isPending || startEssayMutation.isPending || startEssayQuestionMutation.isPending) && (
          <div className="fixed inset-0 bg-background/80 flex items-center justify-center z-50">
            <div className="text-center">
              <Loader2 className="w-8 h-8 animate-spin mx-auto mb-3 text-primary" />
              <p className="text-sm text-muted-foreground">正在準備題目...</p>
            </div>
          </div>
        )}
        {view === 'type_select' && (
          <TypeSelectPage
            onSelectMC={() => setView('mc_list')}
            onSelectEssay={() => setView('essay_list')}
            onHistory={() => setView('history')}
            essayEnabled={essayEnabled}
          />
        )}
        {view === 'mc_list' && (
          <ExamList
            onSelect={handleSelectExam}
            onBack={() => setView('type_select')}
            onViewStats={(exam) => { setSelectedExam(exam); setView('question_stats'); }}
          />
        )}
        {view === 'essay_list' && (
          <EssayExamList
            onSelect={handleSelectEssay}
            onBack={() => setView('type_select')}
          />
        )}
        {view === 'essay_questions' && selectedExam && (
          <EssayQuestionList
            exam={selectedExam}
            onSelectQuestion={(q) => handleSelectEssayQuestion(selectedExam, q)}
            onBack={() => { setView('essay_list'); setSelectedExam(null); }}
          />
        )}
        {/* setup view 已移除，點開始練習直接開始 */}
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
            examId={selectedExam?.id}
            onRetry={handleRetry}
            onRetryWrong={handleRetryWrong}
            onBack={() => { setView('mc_list'); setSelectedExam(null); setResultData(null); }}
          />
        )}
        {view === 'history' && (
          <PracticeHistory onBack={() => setView('type_select')} onRetryWrong={handleRetryWrongFromHistory} />
        )}
        {view === 'question_stats' && selectedExam && (
          <QuestionStatsPage
            exam={selectedExam}
            onBack={() => { setView('mc_list'); setSelectedExam(null); }}
            onPracticeQuestion={(questionId) => {
              // 練習單題：對該題目開始練習
              startMutation.mutate({
                examId: selectedExam.id,
                difficulty: 'all',
                practiceType: 'multiple_choice',
                wrongQuestionIds: [questionId],
                retryWrongOnly: true,
              });
              setView('practice');
            }}
          />
        )}
        {view === 'essay_practice' && essaySingleData && (
          <EssaySingleSession
            examId={essaySingleData.examId}
            examTitle={essaySingleData.examTitle}
            question={essaySingleData.question}
            attemptId={essaySingleData.attemptId}
            onBack={() => {
              setView('essay_questions');
              setEssaySingleData(null);
              utils.aiStudent.listEssayQuestions.invalidate();
            }}
          />
        )}
      </div>

      {/* 申論題單題扣點確認對話框 */}
      <AlertDialog
        open={!!essayQuestionConfirm?.open}
        onOpenChange={(open) => { if (!open) setEssayQuestionConfirm(null); }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>💳 確認扣除點數</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  此申論題需要消耗點數才能作答。<strong>付費後可無限次作答，不重複扣點。</strong>
                </p>
                <div className="rounded-md bg-muted px-4 py-3 space-y-1.5">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">題目</span>
                    <span className="font-medium line-clamp-1 max-w-[200px]">{essayQuestionConfirm?.question?.question?.slice(0, 30)}{(essayQuestionConfirm?.question?.question?.length || 0) > 30 ? '...' : ''}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">首次扣除</span>
                    <span className="font-bold text-amber-600">{essayQuestionConfirm?.question?.pointCost} 點</span>
                  </div>
                  <div className="flex justify-between text-sm border-t pt-1.5 mt-1">
                    <span className="text-muted-foreground">目前餘額</span>
                    <span className={`font-semibold ${balance < (essayQuestionConfirm?.question?.pointCost ?? 0) ? 'text-red-500' : 'text-green-600'}`}>
                      {balance} 點
                    </span>
                  </div>
                </div>
                {balance < (essayQuestionConfirm?.question?.pointCost ?? 0) && (
                  <p className="text-sm text-red-500 font-medium">⚠️ 點數不足，無法開始作答。</p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setEssayQuestionConfirm(null)}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={balance < (essayQuestionConfirm?.question?.pointCost ?? 0) || startEssayQuestionMutation.isPending}
              onClick={() => {
                if (essayQuestionConfirm) {
                  startEssayQuestionMutation.mutate({
                    examId: essayQuestionConfirm.exam.id,
                    questionId: essayQuestionConfirm.question.id,
                  });
                }
              }}
            >
              {startEssayQuestionMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
              確認（扣 {essayQuestionConfirm?.question?.pointCost} 點）
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 扣點確認對話框 */}
      <AlertDialog
        open={pointConfirm.open}
        onOpenChange={(open) => { if (!open) setPointConfirm({ open: false, alreadyPaid: false, settings: null }); }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>💳 確認扣除點數</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  此題庫需要消耗點數才能練習。<strong>付費後可無限次練習，不重複扣點。</strong>
                </p>
                <div className="rounded-md bg-muted px-4 py-3 space-y-1.5">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">題庫名稱</span>
                    <span className="font-medium">{selectedExam?.title}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">首次扣除</span>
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
                  <p className="text-sm text-red-500 font-medium">⚠️ 點數不足，無法開始練習。</p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setPointConfirm({ open: false, alreadyPaid: false, practiceType: 'multiple_choice', settings: null })}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={balance < (selectedExam?.pointCost ?? 0)}
              onClick={() => {
                const s = pointConfirm.settings;
                const pt = pointConfirm.practiceType;
                setPointConfirm({ open: false, alreadyPaid: false, practiceType: 'multiple_choice', settings: null });
                if (pt === 'essay' && selectedExam) {
                  startEssayMutation.mutate({
                    examId: selectedExam.id,
                    difficulty: 'all',
                    practiceType: 'essay',
                  });
                } else if (s) {
                  doStartPractice(s);
                }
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
