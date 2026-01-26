import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { BookOpen, Clock, Target, ArrowLeft, Loader2 } from "lucide-react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";

export default function ExamPractice() {
  const [, setLocation] = useLocation();
  const [examId, setExamId] = useState<string>("");

  // 獲取可用考卷列表（只顯示已發布的）
  const { data: exams, isLoading: examsLoading } = trpc.practiceExams.list.useQuery({
    status: "published",
  });

  // 獲取練習統計
  const { data: stats } = trpc.practiceExams.getStatistics.useQuery();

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
            {/* 考卷選擇 */}
            <div className="space-y-2">
              <Label htmlFor="exam">考卷</Label>
              <Select value={examId} onValueChange={setExamId}>
                <SelectTrigger id="exam">
                  <SelectValue placeholder="請選擇考卷" />
                </SelectTrigger>
                <SelectContent>
                  {examsLoading ? (
                    <div className="flex items-center justify-center p-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span className="ml-2">載入中...</span>
                    </div>
                  ) : exams && exams.length > 0 ? (
                    exams.map((exam) => (
                      <SelectItem key={exam.id} value={exam.id.toString()}>
                        {exam.title} ({exam.totalQuestions} 題)
                      </SelectItem>
                    ))
                  ) : (
                    <div className="p-2 text-sm text-muted-foreground">
                      目前沒有可用的考卷
                    </div>
                  )}
                </SelectContent>
              </Select>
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
