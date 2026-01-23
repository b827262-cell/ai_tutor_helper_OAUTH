import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2, AlertCircle, CheckCircle2, RotateCcw, BookOpen, Home } from "lucide-react";
import { useLocation } from "wouter";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export default function WrongQuestions() {
  const [, setLocation] = useLocation();
  const [selectedTab, setSelectedTab] = useState<string>("all");
  const [reviewingQuestion, setReviewingQuestion] = useState<any>(null);
  const [selectedAnswer, setSelectedAnswer] = useState<string>("");
  const [showResult, setShowResult] = useState(false);
  const [result, setResult] = useState<any>(null);

  // 獲取錯題記錄
  const { data: wrongQuestions, refetch: refetchWrongQuestions } = trpc.exam.getWrongQuestions.useQuery({ limit: 50 });

  // 獲取科目列表
  const { data: subjects } = trpc.exam.getSubjects.useQuery();

  // 獲取用戶統計
  const { data: stats } = trpc.exam.getMyStats.useQuery();

  // 提交答案
  const submitAnswerMutation = trpc.exam.submitAnswer.useMutation({
    onSuccess: (data) => {
      setResult(data);
      setShowResult(true);
      refetchWrongQuestions();

      if (data.isCorrect) {
        toast.success("答對了！🎉", {
          description: "繼續保持！",
        });
      } else {
        toast.error("還是答錯了", {
          description: "再仔細看看解析吧！",
        });
      }
    },
    onError: (error) => {
      toast.error("提交失敗", {
        description: error.message,
      });
    },
  });

  // 獲取題目詳情（用於重做）
  const { data: questionDetail, refetch: refetchQuestionDetail } = trpc.exam.getQuestionById.useQuery(
    { id: reviewingQuestion?.questionId || 0 },
    { enabled: reviewingQuestion !== null }
  );

  const handleReview = (wrongQuestion: any) => {
    setReviewingQuestion(wrongQuestion);
    setSelectedAnswer("");
    setShowResult(false);
    setResult(null);
    refetchQuestionDetail();
  };

  const handleSubmit = () => {
    if (!selectedAnswer) {
      toast.error("請選擇答案", {
        description: "請先選擇一個選項再提交",
      });
      return;
    }

    submitAnswerMutation.mutate({
      questionId: reviewingQuestion.questionId,
      userAnswer: selectedAnswer,
    });
  };

  const handleBackToList = () => {
    setReviewingQuestion(null);
    setSelectedAnswer("");
    setShowResult(false);
    setResult(null);
  };

  // 按科目分組錯題
  const wrongQuestionsBySubject = wrongQuestions?.reduce((acc: any, wq: any) => {
    const question = wq.questionId; // 這裡需要從 questionId 獲取完整題目信息
    // 暫時使用 questionId 作為分組依據
    if (!acc[wq.questionId]) {
      acc[wq.questionId] = [];
    }
    acc[wq.questionId].push(wq);
    return acc;
  }, {});

  // 計算錯題統計
  const totalWrongQuestions = wrongQuestions?.length || 0;
  const wrongQuestionsBySubjectCount = stats?.reduce((acc: any, stat: any) => {
    const subject = subjects?.find((s) => s.id === stat.subjectId);
    if (subject) {
      const wrongCount = stat.totalQuestions - stat.correctCount;
      if (wrongCount > 0) {
        acc.push({
          subjectId: stat.subjectId,
          subjectName: subject.name,
          wrongCount,
          totalCount: stat.totalQuestions,
        });
      }
    }
    return acc;
  }, []) || [];

  if (reviewingQuestion && questionDetail) {
    // 重做模式
    return (
      <div className="container max-w-4xl py-8">
        <div className="mb-6">
          <Button variant="outline" onClick={handleBackToList}>
            ← 返回錯題列表
          </Button>
        </div>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Badge variant="outline">{questionDetail.year} 年</Badge>
                <Badge variant={
                  questionDetail.difficulty === "easy" ? "default" :
                  questionDetail.difficulty === "medium" ? "secondary" : "destructive"
                }>
                  {questionDetail.difficulty === "easy" ? "簡單" :
                   questionDetail.difficulty === "medium" ? "中等" : "困難"}
                </Badge>
                <Badge variant="destructive">錯題複習</Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* 題目 */}
            <div>
              <h3 className="text-lg font-semibold mb-4">{questionDetail.questionText}</h3>

              {/* 選項 */}
              {!showResult && (
                <RadioGroup value={selectedAnswer} onValueChange={setSelectedAnswer}>
                  <div className="space-y-3">
                    {["A", "B", "C", "D"].map((option) => {
                      const optionText = (questionDetail as any)[`option${option}`];
                      if (!optionText) return null;

                      return (
                        <div key={option} className="flex items-center space-x-2 p-3 border rounded-lg hover:bg-accent">
                          <RadioGroupItem value={option} id={`option-${option}`} />
                          <Label htmlFor={`option-${option}`} className="flex-1 cursor-pointer">
                            {optionText}
                          </Label>
                        </div>
                      );
                    })}
                  </div>
                </RadioGroup>
              )}

              {/* 答題結果 */}
              {showResult && result && (
                <div className="space-y-4">
                  {/* 顯示選項和正確答案 */}
                  <div className="space-y-3">
                    {["A", "B", "C", "D"].map((option) => {
                      const optionText = (questionDetail as any)[`option${option}`];
                      if (!optionText) return null;

                      const isUserAnswer = selectedAnswer === option;
                      const isCorrectAnswer = result.correctAnswer === option;

                      return (
                        <div
                          key={option}
                          className={`p-3 border rounded-lg ${
                            isCorrectAnswer ? "bg-green-50 border-green-500" :
                            isUserAnswer && !result.isCorrect ? "bg-red-50 border-red-500" :
                            "bg-background"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            {isCorrectAnswer && <CheckCircle2 className="h-5 w-5 text-green-600" />}
                            {isUserAnswer && !result.isCorrect && <AlertCircle className="h-5 w-5 text-red-600" />}
                            <span>{optionText}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* 解析 */}
                  {result.explanation && (
                    <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
                      <h4 className="font-semibold mb-2 text-blue-900">📖 解析</h4>
                      <p className="text-blue-800">{result.explanation}</p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 按鈕 */}
            <div className="flex gap-4">
              {!showResult ? (
                <Button
                  onClick={handleSubmit}
                  disabled={!selectedAnswer || submitAnswerMutation.isPending}
                  className="flex-1"
                >
                  {submitAnswerMutation.isPending ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      提交中...
                    </>
                  ) : (
                    "提交答案"
                  )}
                </Button>
              ) : (
                <>
                  <Button onClick={handleBackToList} variant="outline" className="flex-1">
                    返回列表
                  </Button>
                  {!result.isCorrect && (
                    <Button onClick={() => {
                      setSelectedAnswer("");
                      setShowResult(false);
                      setResult(null);
                    }} className="flex-1">
                      <RotateCcw className="mr-2 h-4 w-4" />
                      再試一次
                    </Button>
                  )}
                </>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // 錯題列表模式
  return (
    <div className="container max-w-7xl py-8">
      <div className="mb-8 flex items-center gap-4">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setLocation("/")}
          title="返回首頁"
        >
          <Home className="w-5 h-5" />
        </Button>
        <div>
          <h1 className="text-3xl font-bold mb-2">錯題本</h1>
          <p className="text-muted-foreground">
            複習你答錯的題目，加強弱點知識
          </p>
        </div>
      </div>

      {/* 統計卡片 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">總錯題數</CardTitle>
            <AlertCircle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalWrongQuestions}</div>
            <p className="text-xs text-muted-foreground">
              需要加強複習
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">涉及科目</CardTitle>
            <BookOpen className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{wrongQuestionsBySubjectCount.length}</div>
            <p className="text-xs text-muted-foreground">
              個科目有錯題
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">最弱科目</CardTitle>
            <AlertCircle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {wrongQuestionsBySubjectCount[0]?.subjectName || "無"}
            </div>
            <p className="text-xs text-muted-foreground">
              {wrongQuestionsBySubjectCount[0] ? `${wrongQuestionsBySubjectCount[0].wrongCount} 題錯誤` : "暫無數據"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* 按科目分類的錯題 */}
      <Card>
        <CardHeader>
          <CardTitle>錯題列表</CardTitle>
          <CardDescription>點擊「重做」按鈕複習錯題</CardDescription>
        </CardHeader>
        <CardContent>
          {wrongQuestions && wrongQuestions.length > 0 ? (
            <Tabs value={selectedTab} onValueChange={setSelectedTab}>
              <TabsList className="mb-4">
                <TabsTrigger value="all">全部 ({wrongQuestions.length})</TabsTrigger>
                {wrongQuestionsBySubjectCount.map((subject: any) => (
                  <TabsTrigger key={subject.subjectId} value={subject.subjectId.toString()}>
                    {subject.subjectName} ({subject.wrongCount})
                  </TabsTrigger>
                ))}
              </TabsList>

              <TabsContent value="all">
                <div className="space-y-4">
                  {wrongQuestions.map((wq: any) => (
                    <div key={wq.id} className="p-4 border rounded-lg hover:bg-accent">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-2">
                            <Badge variant="destructive">錯誤</Badge>
                            <span className="text-sm text-muted-foreground">
                              {new Date(wq.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          <div className="font-medium mb-2">題目 ID: {wq.questionId}</div>
                          <div className="text-sm text-muted-foreground">
                            你的答案：{wq.userAnswer}
                          </div>
                        </div>
                        <Button onClick={() => handleReview(wq)}>
                          <RotateCcw className="mr-2 h-4 w-4" />
                          重做
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </TabsContent>

              {wrongQuestionsBySubjectCount.map((subject: any) => (
                <TabsContent key={subject.subjectId} value={subject.subjectId.toString()}>
                  <div className="space-y-4">
                    {wrongQuestions
                      .filter((wq: any) => {
                        // 這裡需要根據 questionId 查詢題目的 subjectId
                        // 暫時顯示所有錯題
                        return true;
                      })
                      .map((wq: any) => (
                        <div key={wq.id} className="p-4 border rounded-lg hover:bg-accent">
                          <div className="flex items-start justify-between">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-2">
                                <Badge variant="destructive">錯誤</Badge>
                                <span className="text-sm text-muted-foreground">
                                  {new Date(wq.createdAt).toLocaleDateString()}
                                </span>
                              </div>
                              <div className="font-medium mb-2">題目 ID: {wq.questionId}</div>
                              <div className="text-sm text-muted-foreground">
                                你的答案：{wq.userAnswer}
                              </div>
                            </div>
                            <Button onClick={() => handleReview(wq)}>
                              <RotateCcw className="mr-2 h-4 w-4" />
                              重做
                            </Button>
                          </div>
                        </div>
                      ))}
                  </div>
                </TabsContent>
              ))}
            </Tabs>
          ) : (
            <div className="text-center py-12 text-muted-foreground">
              <CheckCircle2 className="h-12 w-12 mx-auto mb-4 text-green-500" />
              <p className="text-lg font-semibold mb-2">太棒了！</p>
              <p>目前沒有錯題，繼續保持！</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
