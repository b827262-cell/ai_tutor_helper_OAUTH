import { useState, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Loader2, CheckCircle, XCircle, RefreshCw } from "lucide-react";
import { toast } from "sonner";

export default function EssayPractice() {
  const [studentAnswer, setStudentAnswer] = useState("");
  const [currentQuestion, setCurrentQuestion] = useState<any>(null);
  const [gradingResult, setGradingResult] = useState<any>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showStandardAnswer, setShowStandardAnswer] = useState(false);

  // 獲取隨機題目
  const { data: questionData, refetch: fetchQuestion, isLoading: isLoadingQuestion, error: questionError } = trpc.essayGrading.getRandomQuestion.useQuery(
    {},
    {
      enabled: false,
    }
  );

  // 處理查詢結果
  useEffect(() => {
    if (questionData?.data) {
      setCurrentQuestion(questionData.data);
      setStudentAnswer("");
      setGradingResult(null);
    }
  }, [questionData]);

  // 處理查詢錯誤
  useEffect(() => {
    if (questionError) {
      toast.error(questionError.message);
    }
  }, [questionError]);

  // 提交作答並批改
  const submitMutation = trpc.essayGrading.submitAndGrade.useMutation({
    onSuccess: (data) => {
      setGradingResult(data.data);
      setIsSubmitting(false);
      toast.success("批改完成！");
    },
    onError: (error) => {
      toast.error(error.message);
      setIsSubmitting(false);
    },
  });

  const handleGetQuestion = () => {
    setShowStandardAnswer(false);
    fetchQuestion();
  };

  const handleSubmit = () => {
    if (!studentAnswer.trim()) {
      toast.error("請輸入答案");
      return;
    }

    if (!currentQuestion) {
      toast.error("請先獲取題目");
      return;
    }

    setIsSubmitting(true);
    submitMutation.mutate({
      cacheId: currentQuestion.id,
      question: currentQuestion.question,
      standardAnswer: currentQuestion.standardAnswer,
      studentAnswer: studentAnswer.trim(),
    });
  };

  const handleRetry = () => {
    setStudentAnswer("");
    setGradingResult(null);
    setShowStandardAnswer(false);
  };

  const getGradeColor = (grade: string) => {
    switch (grade) {
      case "A":
        return "bg-green-500";
      case "B":
        return "bg-blue-500";
      case "C":
        return "bg-yellow-500";
      case "D":
        return "bg-orange-500";
      case "E":
        return "bg-red-500";
      default:
        return "bg-gray-500";
    }
  };

  const getGradeText = (grade: string) => {
    switch (grade) {
      case "A":
        return "優秀";
      case "B":
        return "良好";
      case "C":
        return "尚可";
      case "D":
        return "待加強";
      case "E":
        return "不及格";
      default:
        return "";
    }
  };

  return (
    <div className="container mx-auto py-8 max-w-4xl">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2">申論題練習</h1>
        <p className="text-muted-foreground">
          從快取系統中隨機抽取申論題進行練習，AI 會根據標準答案進行多維度評分
        </p>
      </div>

      {!currentQuestion && !gradingResult && (
        <Card>
          <CardHeader>
            <CardTitle>開始練習</CardTitle>
            <CardDescription>點擊下方按鈕獲取一道隨機申論題</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={handleGetQuestion} disabled={isLoadingQuestion} className="w-full">
              {isLoadingQuestion ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  載入中...
                </>
              ) : (
                "獲取題目"
              )}
            </Button>
          </CardContent>
        </Card>
      )}

      {currentQuestion && !gradingResult && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>題目</CardTitle>
              <Badge variant="outline">{currentQuestion.category}</Badge>
            </CardHeader>
            <CardContent>
              <p className="text-lg whitespace-pre-wrap">{currentQuestion.question}</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>你的答案</CardTitle>
              <CardDescription>請根據題目要求作答，盡量完整且有條理</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Textarea
                value={studentAnswer}
                onChange={(e) => setStudentAnswer(e.target.value)}
                placeholder="請輸入你的答案..."
                className="min-h-[300px]"
                disabled={isSubmitting}
              />
              <div className="flex gap-2">
                <Button onClick={handleSubmit} disabled={isSubmitting || !studentAnswer.trim()} className="flex-1">
                  {isSubmitting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      批改中...
                    </>
                  ) : (
                    "送出批改"
                  )}
                </Button>
                <Button variant="outline" onClick={handleGetQuestion} disabled={isSubmitting}>
                  <RefreshCw className="mr-2 h-4 w-4" />
                  換一題
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {gradingResult && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>批改結果</CardTitle>
                <div className="flex items-center gap-4">
                  <Badge className={`${getGradeColor(gradingResult.grade)} text-white text-lg px-4 py-2`}>
                    {gradingResult.grade} - {getGradeText(gradingResult.grade)}
                  </Badge>
                  <div className="text-3xl font-bold">{gradingResult.totalScore} 分</div>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* 各維度得分 */}
              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 border rounded-lg">
                  <div className="text-sm text-muted-foreground mb-1">內容完整度</div>
                  <div className="text-2xl font-bold">{gradingResult.contentScore} / 40</div>
                </div>
                <div className="p-4 border rounded-lg">
                  <div className="text-sm text-muted-foreground mb-1">正確性</div>
                  <div className="text-2xl font-bold">{gradingResult.correctnessScore} / 30</div>
                </div>
                <div className="p-4 border rounded-lg">
                  <div className="text-sm text-muted-foreground mb-1">邏輯性</div>
                  <div className="text-2xl font-bold">{gradingResult.logicScore} / 15</div>
                </div>
                <div className="p-4 border rounded-lg">
                  <div className="text-sm text-muted-foreground mb-1">表達能力</div>
                  <div className="text-2xl font-bold">{gradingResult.expressionScore} / 15</div>
                </div>
              </div>

              {/* 關鍵要點檢核 */}
              <div className="space-y-4">
                <div>
                  <h3 className="font-semibold mb-2 flex items-center gap-2">
                    <CheckCircle className="h-5 w-5 text-green-500" />
                    已答到的關鍵要點
                  </h3>
                  {gradingResult.keyPointsCovered.length > 0 ? (
                    <ul className="list-disc list-inside space-y-1">
                      {gradingResult.keyPointsCovered.map((point: string, index: number) => (
                        <li key={index} className="text-green-700">
                          {point}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground">無</p>
                  )}
                </div>

                <div>
                  <h3 className="font-semibold mb-2 flex items-center gap-2">
                    <XCircle className="h-5 w-5 text-red-500" />
                    未答到的關鍵要點
                  </h3>
                  {gradingResult.keyPointsMissed.length > 0 ? (
                    <ul className="list-disc list-inside space-y-1">
                      {gradingResult.keyPointsMissed.map((point: string, index: number) => (
                        <li key={index} className="text-red-700">
                          {point}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground">無</p>
                  )}
                </div>
              </div>

              {/* 詳細評語 */}
              <div>
                <h3 className="font-semibold mb-2">詳細評語</h3>
                <Alert>
                  <AlertDescription className="whitespace-pre-wrap">{gradingResult.detailedFeedback}</AlertDescription>
                </Alert>
              </div>

              {/* 標準答案參考 */}
              <div>
                {!showStandardAnswer ? (
                  <Button
                    onClick={() => setShowStandardAnswer(true)}
                    variant="outline"
                    className="w-full"
                  >
                    查看標準答案
                  </Button>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold">標準答案參考</h3>
                      <Button
                        onClick={() => setShowStandardAnswer(false)}
                        variant="ghost"
                        size="sm"
                      >
                        隱藏
                      </Button>
                    </div>
                    <div className="p-4 bg-muted rounded-lg">
                      <p className="whitespace-pre-wrap">{currentQuestion.standardAnswer}</p>
                    </div>
                  </div>
                )}
              </div>

              {/* 操作按鈕 */}
              <div className="flex gap-2">
                <Button onClick={handleRetry} variant="outline" className="flex-1">
                  重新作答此題
                </Button>
                <Button onClick={handleGetQuestion} className="flex-1">
                  <RefreshCw className="mr-2 h-4 w-4" />
                  練習下一題
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
