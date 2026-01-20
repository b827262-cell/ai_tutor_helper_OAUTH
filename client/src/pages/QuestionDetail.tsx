import { useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { trpc } from "@/lib/trpc";
import {
  ArrowLeft,
  Loader2,
  Copy,
  Download,
  CheckCircle2,
  ChevronRight,
  Sparkles,
} from "lucide-react";
import { Link, useParams } from "wouter";
import { toast } from "sonner";
import { Streamdown } from "streamdown";

export default function QuestionDetail() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [selectedSubQuestion, setSelectedSubQuestion] = useState<string | null>(null);

  const questionQuery = trpc.question.getById.useQuery(
    { id: parseInt(id!) },
    { enabled: !!id }
  );

  const solutionsQuery = trpc.solution.getByQuestionId.useQuery(
    { questionId: parseInt(id!) },
    { enabled: !!id }
  );

  const solveMutation = trpc.solution.solve.useMutation({
    onSuccess: () => {
      toast.success("解答生成成功！");
      solutionsQuery.refetch();
    },
    onError: (error) => {
      toast.error(`解答失敗: ${error.message}`);
    },
  });

  const handleSolve = (content: string, subject?: string) => {
    solveMutation.mutate({
      questionId: parseInt(id!),
      questionContent: content,
      subject: subject,
    });
  };

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success("已複製到剪貼簿");
  };

  const handleDownloadPDF = () => {
    toast.info("PDF下載功能開發中");
  };

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p>請先登入</p>
      </div>
    );
  }

  if (questionQuery.isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-12 h-12 animate-spin text-primary mx-auto mb-4" />
          <p className="text-muted-foreground">載入中...</p>
        </div>
      </div>
    );
  }

  if (!questionQuery.data) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p>題目不存在</p>
      </div>
    );
  }

  const question = questionQuery.data;
  const solutions = solutionsQuery.data || [];
  const latestSolution = solutions[0];

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card sticky top-0 z-10">
        <div className="container py-4">
          <div className="flex items-center justify-between">
            <Link href="/questions">
              <Button variant="ghost" size="sm">
                <ArrowLeft className="w-4 h-4 mr-2" />
                返回列表
              </Button>
            </Link>
            <div className="flex items-center gap-2">
              {latestSolution && (
                <>
                  <Button variant="outline" size="sm" onClick={() => handleCopy(latestSolution.content)}>
                    <Copy className="w-4 h-4 mr-2" />
                    複製解答
                  </Button>
                  <Button variant="outline" size="sm" onClick={handleDownloadPDF}>
                    <Download className="w-4 h-4 mr-2" />
                    下載PDF
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="container py-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 h-[calc(100vh-120px)]">
          {/* Left: Question */}
          <div className="flex flex-col gap-4 overflow-y-auto">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  題目內容
                  {question.subject && (
                    <span className="text-sm font-normal text-muted-foreground px-2 py-1 bg-primary/10 rounded">
                      {question.subject}
                    </span>
                  )}
                  {question.difficulty && (
                    <span
                      className={`text-sm font-normal px-2 py-1 rounded ${
                        question.difficulty === "easy"
                          ? "bg-green-500/10 text-green-500"
                          : question.difficulty === "medium"
                          ? "bg-yellow-500/10 text-yellow-500"
                          : "bg-red-500/10 text-red-500"
                      }`}
                    >
                      {question.difficulty === "easy"
                        ? "簡單"
                        : question.difficulty === "medium"
                        ? "中等"
                        : "困難"}
                    </span>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {question.fileUrl && question.fileType === "image" && (
                  <img
                    src={question.fileUrl}
                    alt="Question"
                    className="w-full rounded-lg border border-border"
                  />
                )}
                <div className="prose prose-invert max-w-none">
                  <Streamdown>{question.content || "無內容"}</Streamdown>
                </div>
              </CardContent>
            </Card>

            {/* Multi-question split */}
            {question.isMultiQuestion === 1 && question.subQuestions && question.subQuestions.length > 1 && (
              <Card>
                <CardHeader>
                  <CardTitle>題組拆解</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {question.subQuestions.map((subQ: any) => (
                    <div
                      key={subQ.id}
                      className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                        selectedSubQuestion === subQ.id
                          ? "border-primary bg-primary/5"
                          : "border-border hover:border-primary/50"
                      }`}
                      onClick={() => setSelectedSubQuestion(subQ.id)}
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <p className="font-medium text-sm mb-1">題目 {subQ.id}</p>
                          <p className="text-sm text-muted-foreground line-clamp-2">{subQ.content}</p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-muted-foreground flex-shrink-0 mt-1" />
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>

          {/* Right: Solution */}
          <div className="flex flex-col gap-4 overflow-y-auto">
            {!latestSolution ? (
              <Card className="h-full flex items-center justify-center">
                <CardContent className="text-center py-12">
                  <Sparkles className="w-16 h-16 text-primary mx-auto mb-4" />
                  <h3 className="text-xl font-semibold mb-2">準備開始解題</h3>
                  <p className="text-muted-foreground mb-6">
                    {selectedSubQuestion
                      ? `點擊下方按鈕解答題目 ${selectedSubQuestion}`
                      : "點擊下方按鈕開始AI解題"}
                  </p>
                  <Button
                    size="lg"
                    onClick={() => {
                      const content = selectedSubQuestion
                        ? question.subQuestions?.find((sq: any) => sq.id === selectedSubQuestion)?.content
                        : question.content;
                      handleSolve(content || "", question.subject || undefined);
                    }}
                    disabled={solveMutation.isPending}
                  >
                    {solveMutation.isPending ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        解題中...
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4 mr-2" />
                        開始解題
                      </>
                    )}
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5 text-green-500" />
                    解答內容
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Summary */}
                  <div className="p-4 bg-primary/5 rounded-lg border border-primary/20">
                    <h4 className="font-semibold mb-2">解答摘要</h4>
                    <div className="prose prose-invert max-w-none text-sm">
                      <Streamdown>{latestSolution.content}</Streamdown>
                    </div>
                  </div>

                  {/* Detailed Steps */}
                  {latestSolution.steps && latestSolution.steps.length > 0 && (
                    <div>
                      <h4 className="font-semibold mb-3">詳細步驟</h4>
                      <Accordion type="multiple" className="space-y-2">
                        {latestSolution.steps.map((step: any, index: number) => (
                          <AccordionItem
                            key={index}
                            value={`step-${index}`}
                            className="border border-border rounded-lg px-4"
                          >
                            <AccordionTrigger className="hover:no-underline">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center text-primary font-semibold text-sm">
                                  {step.step}
                                </div>
                                <span className="font-medium">{step.title}</span>
                              </div>
                            </AccordionTrigger>
                            <AccordionContent className="pt-4 pb-2">
                              <div className="prose prose-invert max-w-none text-sm">
                                <Streamdown>{step.content}</Streamdown>
                                {step.formula && (
                                  <div className="mt-3 p-3 bg-secondary/30 rounded font-mono text-sm">
                                    <Streamdown>{step.formula}</Streamdown>
                                  </div>
                                )}
                              </div>
                            </AccordionContent>
                          </AccordionItem>
                        ))}
                      </Accordion>
                    </div>
                  )}

                  {/* Metadata */}
                  <div className="flex items-center gap-4 text-xs text-muted-foreground pt-4 border-t border-border">
                    <span>模型: {latestSolution.model}</span>
                    {latestSolution.responseTime && (
                      <span>耗時: {(latestSolution.responseTime / 1000).toFixed(2)}秒</span>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
