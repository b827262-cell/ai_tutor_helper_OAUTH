import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { BookOpen, Clock, Target, ArrowLeft, Loader2, Search } from "lucide-react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";

export default function ExamPractice() {
  const [, setLocation] = useLocation();
  const [examId, setExamId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // 獲取可用考卷列表（只顯示已發布的）
  const { data: exams, isLoading: examsLoading } = trpc.practiceExams.list.useQuery({
    status: "published",
  });

  // 獲取練習統計
  const { data: stats } = trpc.practiceExams.getStatistics.useQuery();

  // 過濾考卷（支援多關鍵字搜尋）
  const filteredExams = useMemo(() => {
    if (!exams) return [];
    if (!searchQuery.trim()) return exams;

    const keywords = searchQuery.toLowerCase().split(' ').filter(k => k.trim());
    return exams.filter((exam) => {
      const searchableText = [
        exam.title,
        exam.description || '',
        exam.category || '',
        exam.subject || '',
        exam.year?.toString() || ''
      ].join(' ').toLowerCase();
      
      // 所有關鍵字都必須匹配
      return keywords.every(keyword => searchableText.includes(keyword));
    });
  }, [exams, searchQuery]);

  // 開始練習 mutation
  const startPracticeMutation = trpc.practiceExams.start.useMutation({
    onSuccess: (data) => {
      toast.success("練習已開始");
      // 導航到練習頁面（TODO: 創建練習頁面）
      setLocation(`/student/exam/practice/${data.recordId}`);
    },
    onError: (error) => {
      toast.error(error.message || "開始練習失敗");
    },
  });

  const handleStartExam = () => {
    if (!examId) {
      toast.error("請選擇考卷");
      return;
    }
    // 獲取選中的考卷資訊
    const selectedExam = exams?.find(e => e.id === parseInt(examId));
    if (!selectedExam) {
      toast.error("找不到考卷");
      return;
    }
    // 計算總分（假設每題 1 分）
    const totalScore = selectedExam.totalQuestions;
    startPracticeMutation.mutate({ 
      practiceExamId: parseInt(examId),
      totalScore 
    });
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-muted">
      <div className="container mx-auto py-12 px-4">
        {/* 標題區域 */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold mb-2">考試練題系統</h1>
            <p className="text-muted-foreground">
              選擇科目和題目數量，開始練習考試
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={() => setLocation("/student")} title="返回學員專區">
            <ArrowLeft className="w-5 h-5" />
          </Button>
        </div>

        {/* 考試設置卡片 */}
        <Card className="max-w-2xl mx-auto">
          <CardHeader>
            <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mb-4">
              <BookOpen className="w-6 h-6 text-primary" />
            </div>
            <CardTitle>設置考試參數</CardTitle>
            <CardDescription>
              選擇你想練習的考卷，題目自動匹配考卷內容
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* 考卷搜尋 */}
            <div className="space-y-2">
              <Label htmlFor="exam-search">考卷搜尋</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  id="exam-search"
                  placeholder="搜尋考卷（支援多關鍵字，例如：114 高考 國文）"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10"
                />
              </div>
            </div>

            {/* 考卷列表 */}
            <div className="space-y-2">
              <Label>可用考卷</Label>
              <div className="border rounded-md max-h-[300px] overflow-y-auto">
                {examsLoading ? (
                  <div className="flex items-center justify-center p-4">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span className="ml-2">載入中...</span>
                  </div>
                ) : filteredExams.length > 0 ? (
                  <div className="divide-y">
                    {filteredExams.map((exam) => (
                      <div
                        key={exam.id}
                        className={`p-3 cursor-pointer hover:bg-accent transition-colors ${
                          examId === exam.id.toString() ? 'bg-accent border-l-4 border-primary' : ''
                        }`}
                        onClick={() => setExamId(exam.id.toString())}
                      >
                        <div className="font-medium">{exam.title}</div>
                        <div className="text-sm text-muted-foreground mt-1">
                          {exam.totalQuestions} 題
                          {exam.description && ` · ${exam.description}`}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 text-sm text-muted-foreground text-center">
                    {searchQuery ? '沒有找到匹配的考卷' : '目前沒有可用的考卷'}
                  </div>
                )}
              </div>
            </div>

            {/* 難度選擇 */}
            <div className="space-y-2">
              <Label htmlFor="difficulty">難度</Label>
              <Select value="中等" disabled>
                <SelectTrigger id="difficulty">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="中等">中等</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* 開始考試按鈕 */}
            <Button 
              className="w-full" 
              size="lg"
              onClick={handleStartExam}
              disabled={startPracticeMutation.isPending}
            >
              {startPracticeMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  準備中...
                </>
              ) : (
                <>
                  <Target className="w-4 h-4 mr-2" />
                  開始練習
                </>
              )}
            </Button>
          </CardContent>
        </Card>

        {/* 快速統計 */}
        <div className="mt-12 max-w-2xl mx-auto">
          <h2 className="text-xl font-bold mb-4">練習記錄</h2>
          <div className="grid md:grid-cols-3 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">總練習次數</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats?.totalPractices || 0}</div>
                <p className="text-xs text-muted-foreground mt-1">
                  <Clock className="w-3 h-3 inline mr-1" />
                  {stats?.totalPractices ? "持續努力中" : "尚未開始練習"}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">平均正確率</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {stats?.averageScore !== undefined ? `${Math.round(stats.averageScore)}%` : "--"}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {stats?.averageScore !== undefined ? "繼續加油" : "開始練習後顯示"}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">累計題數</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats?.totalScore || 0}</div>
                <p className="text-xs text-muted-foreground mt-1">
                  題目
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
