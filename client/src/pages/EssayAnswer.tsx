import { useState, useEffect } from "react";
import { useLocation, useRoute, Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { ArrowLeft, Send, Loader2 } from "lucide-react";
import { Streamdown } from "streamdown";

export default function EssayAnswer() {
  const [, params] = useRoute("/essay-answer/:id");
  const [, setLocation] = useLocation();
  const cacheId = params?.id ? parseInt(params.id) : null;

  const [studentAnswer, setStudentAnswer] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [gradingResult, setGradingResult] = useState<any>(null);

  // 獲取題目詳情
  const { data: essay, isLoading } = trpc.essayGrading.getQuestionById.useQuery(
    { id: cacheId! },
    { enabled: !!cacheId }
  );

  const submitMutation = trpc.essayGrading.submitAndGrade.useMutation({
    onSuccess: (result) => {
      setGradingResult(result);
      setIsSubmitting(false);
      toast.success("批改完成！");
    },
    onError: (error) => {
      setIsSubmitting(false);
      toast.error(error.message || "批改失敗");
    },
  });

  const handleSubmit = () => {
    if (!studentAnswer.trim()) {
      toast.error("請填寫答案");
      return;
    }

    if (!essay) {
      toast.error("題目資料載入失敗");
      return;
    }

    setIsSubmitting(true);
    submitMutation.mutate({
      cacheId: cacheId!,
      question: essay.data.question,
      standardAnswer: essay.data.standardAnswer || "",
      studentAnswer: studentAnswer.trim(),
    });
  };

  const handleRetry = () => {
    setStudentAnswer("");
    setGradingResult(null);
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
          <p className="text-gray-600">載入題目中...</p>
        </div>
      </div>
    );
  }

  if (!essay) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Card className="w-full max-w-md">
          <CardContent className="pt-6">
            <p className="text-center text-gray-600 mb-4">題目不存在或已被刪除</p>
            <Button
              onClick={() => setLocation("/essay-practice")}
              className="w-full"
            >
              <ArrowLeft className="mr-2 h-4 w-4" />
              返回題目列表
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* 頂部導航 */}
      <div className="bg-white border-b sticky top-0 z-10">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center gap-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setLocation("/essay-practice")}
            >
              <ArrowLeft className="mr-2 h-4 w-4" />
              返回列表
            </Button>
            <h1 className="text-xl font-semibold">申論題作答</h1>
          </div>
        </div>
      </div>

      {/* 主要內容 */}
      <div className="container mx-auto px-4 py-8 max-w-4xl">
        {!gradingResult ? (
          /* 作答區 */
          <div className="space-y-6">
            {/* 題目卡片 */}
            <Card>
              <CardHeader>
                <CardTitle>題目</CardTitle>
                {essay.data.source && (
                  <div className="flex gap-2 text-sm text-gray-600">
                    <span>來源：{essay.data.source === "past_exam" ? "考古題" : essay.data.source === "featured" ? "精選題" : "名師題"}</span>
                    {essay.data.year && <span>| 年份：{essay.data.year}</span>}
                    {essay.data.subject && <span>| 考科：{essay.data.subject}</span>}
                  </div>
                )}
              </CardHeader>
              <CardContent>
                <p className="text-lg leading-relaxed whitespace-pre-wrap">
                  {essay.data.question}
                </p>
              </CardContent>
            </Card>

            {/* 作答區 */}
            <Card>
              <CardHeader>
                <CardTitle>您的答案</CardTitle>
              </CardHeader>
              <CardContent>
                <Textarea
                  value={studentAnswer}
                  onChange={(e) => setStudentAnswer(e.target.value)}
                  placeholder="請在此輸入您的答案..."
                  className="min-h-[300px] text-base leading-relaxed"
                />
                <div className="mt-4 flex justify-end">
                  <Button
                    onClick={handleSubmit}
                    disabled={isSubmitting || !studentAnswer.trim()}
                    size="lg"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        批改中...
                      </>
                    ) : (
                      <>
                        <Send className="mr-2 h-4 w-4" />
                        提交批改
                      </>
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        ) : (
          /* 批改結果 */
          <div className="space-y-6">
            {/* 分數卡片 */}
            <Card className="border-2 border-blue-500">
              <CardHeader className="bg-blue-50">
                <CardTitle className="text-center text-2xl">
                  總分：{gradingResult.totalScore} 分
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-6">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="text-center">
                    <p className="text-sm text-gray-600">內容完整度</p>
                    <p className="text-xl font-semibold text-blue-600">
                      {gradingResult.contentScore}/40
                    </p>
                  </div>
                  <div className="text-center">
                    <p className="text-sm text-gray-600">正確性</p>
                    <p className="text-xl font-semibold text-blue-600">
                      {gradingResult.accuracyScore}/30
                    </p>
                  </div>
                  <div className="text-center">
                    <p className="text-sm text-gray-600">邏輯性</p>
                    <p className="text-xl font-semibold text-blue-600">
                      {gradingResult.logicScore}/15
                    </p>
                  </div>
                  <div className="text-center">
                    <p className="text-sm text-gray-600">表達能力</p>
                    <p className="text-xl font-semibold text-blue-600">
                      {gradingResult.expressionScore}/15
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* 批改意見 */}
            <Card>
              <CardHeader>
                <CardTitle>批改意見</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="prose max-w-none">
                  <Streamdown>{gradingResult.feedback}</Streamdown>
                </div>
              </CardContent>
            </Card>

            {/* 您的答案 */}
            <Card>
              <CardHeader>
                <CardTitle>您的答案</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-wrap leading-relaxed">
                  {studentAnswer}
                </p>
              </CardContent>
            </Card>

            {/* 標準答案 */}
            {essay.standardAnswer && (
              <Card>
                <CardHeader>
                  <CardTitle>標準答案</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="whitespace-pre-wrap leading-relaxed">
                    {essay.standardAnswer}
                  </p>
                </CardContent>
              </Card>
            )}

            {/* 操作按鈕 */}
            <div className="flex gap-4 justify-center">
              <Button
                variant="outline"
                onClick={handleRetry}
                size="lg"
              >
                重新作答
              </Button>
              <Button
                onClick={() => setLocation("/essay-practice")}
                size="lg"
              >
                返回列表
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
