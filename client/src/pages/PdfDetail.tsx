import { useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { trpc } from "@/lib/trpc";
import { useLocation, useParams } from "wouter";
import { toast } from "sonner";
import {
  ArrowLeft,
  MessageCircle,
  FileQuestion,
  FileText,
  Lightbulb,
  Loader2,
  Download,
} from "lucide-react";

export default function PdfDetail() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const params = useParams();
  const pdfId = parseInt(params.id || "0");

  const [question, setQuestion] = useState("");
  const [questionType, setQuestionType] = useState<"multiple_choice" | "short_answer" | "essay">("multiple_choice");
  const [questionCount, setQuestionCount] = useState(5);

  // 查詢 PDF 詳情
  const pdfQuery = trpc.knowledgeBase.getById.useQuery({ id: pdfId });

  // 智能問答
  const askQuestionMutation = trpc.knowledgeBase.askQuestion.useMutation({
    onSuccess: (data) => {
      toast.success("問題已回答");
    },
    onError: (error) => {
      toast.error(`問答失敗：${error.message}`);
    },
  });

  // 生成題目
  const generateQuestionsMutation = trpc.knowledgeBase.generateQuestions.useMutation({
    onSuccess: (data) => {
      toast.success(`成功生成 ${data.questions.length} 道題目`);
    },
    onError: (error) => {
      toast.error(`生成題目失敗：${error.message}`);
    },
  });

  // 生成摘要
  const generateSummaryMutation = trpc.knowledgeBase.generateSummary.useMutation({
    onSuccess: (data) => {
      toast.success("摘要已生成");
    },
    onError: (error) => {
      toast.error(`生成摘要失敗：${error.message}`);
    },
  });

  // 提取知識點
  const extractKeyPointsMutation = trpc.knowledgeBase.extractKeyPoints.useMutation({
    onSuccess: (data) => {
      toast.success(`成功提取 ${data.keyPoints.length} 個知識點`);
    },
    onError: (error) => {
      toast.error(`提取知識點失敗：${error.message}`);
    },
  });

  // 儲存題目到題目庫
  const saveQuestionsMutation = trpc.questionBank.batchSaveQuestions.useMutation({
    onSuccess: (data) => {
      toast.success(`成功儲存 ${data.count} 道題目到題目庫`);
    },
    onError: (error) => {
      toast.error(`儲存失敗：${error.message}`);
    },
  });

  // 分析題目類型
  const [pdfType, setPdfType] = useState<string | null>(null);
  const [pdfTypeReason, setPdfTypeReason] = useState<string | null>(null);
  
  const analyzePdfTypeMutation = trpc.knowledgeBase.analyzePdfType.useMutation({
    onSuccess: (data) => {
      setPdfType(data.type);
      setPdfTypeReason(data.reason);
      toast.success(`題目類型：${data.type === 'pure_text' ? '純文字' : data.type === 'with_tables' ? '包含表格' : '包含專業圖片'}`);
    },
    onError: (error) => {
      toast.error(`分析失敗：${error.message}`);
    },
  });

  // 自動拆解考題
  const extractQuestionsMutation = trpc.knowledgeBase.extractQuestions.useMutation({
    onSuccess: (data) => {
      if (data.questionsExtracted > 0) {
        toast.success(`成功拆解 ${data.questionsExtracted} 道考題！`);
        setLocation("/admin/question-bank");
      } else {
        toast.info(data.message);
      }
    },
    onError: (error) => {
      toast.error(`拆解失敗：${error.message}`);
    },
  });

  // 提取 PDF 分頁內容
  const extractPdfPagesMutation = trpc.knowledgeBase.extractPdfPages.useMutation({
    onSuccess: (data) => {
      if (data.skipped) {
        toast.info(data.message);
      } else {
        toast.success(data.message);
      }
      pdfQuery.refetch(); // 重新載入 PDF 資訊
    },
    onError: (error) => {
      toast.error(`提取失敗：${error.message}`);
    },
  });

  const handleAskQuestion = () => {
    if (!question.trim()) {
      toast.error("請輸入問題");
      return;
    }
    askQuestionMutation.mutate({ pdfId, question });
  };

  const handleGenerateQuestions = () => {
    generateQuestionsMutation.mutate({ pdfId, questionType, count: questionCount });
  };

  const handleGenerateSummary = () => {
    generateSummaryMutation.mutate({ pdfId });
  };

  const handleExtractKeyPoints = () => {
    extractKeyPointsMutation.mutate({ pdfId });
  };

  const handleSaveToQuestionBank = () => {
    if (!generateQuestionsMutation.data || !pdfQuery.data) return;
    
    const questions = generateQuestionsMutation.data.questions.map((q: any) => ({
      pdfId: pdfId,
      question: q.question,
      type: questionType,
      options: q.options,
      correctAnswer: q.correctAnswer,
      explanation: q.explanation,
      category: pdfQuery.data?.category || "其他",
      difficulty: "medium" as const,
    }));

    saveQuestionsMutation.mutate({ questions });
  };

  const handleDownloadQuestions = () => {
    if (!generateQuestionsMutation.data) return;
    
    const data = generateQuestionsMutation.data;
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `questions_${pdfId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAnalyzePdfType = () => {
    analyzePdfTypeMutation.mutate({ pdfId });
  };

  const handleExtractQuestions = () => {
    extractQuestionsMutation.mutate({ pdfId });
  };

  const handleExtractPdfPages = () => {
    extractPdfPagesMutation.mutate({ pdfId });
  };

  if (!user || user.role !== "admin") {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Card>
          <CardHeader>
            <CardTitle>權限不足</CardTitle>
            <CardDescription>您沒有權限訪問此頁面</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  if (pdfQuery.isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
      </div>
    );
  }

  if (!pdfQuery.data) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Card>
          <CardHeader>
            <CardTitle>PDF 不存在</CardTitle>
            <CardDescription>找不到指定的 PDF</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => setLocation("/admin/knowledge-base")}>
              <ArrowLeft className="w-4 h-4 mr-2" />
              返回知識庫
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const pdf = pdfQuery.data;

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100">
      {/* 導航欄 */}
      <nav className="bg-white shadow-sm border-b">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button variant="ghost" onClick={() => setLocation("/admin/knowledge-base")}>
              <ArrowLeft className="w-4 h-4 mr-2" />
              返回知識庫
            </Button>
            <h1 className="text-2xl font-bold text-gray-800">{pdf.title}</h1>
          </div>
        </div>
      </nav>

      <div className="container mx-auto px-4 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* 左側：PDF 資訊 */}
          <div className="lg:col-span-1">
            <Card>
              <CardHeader>
                <CardTitle>PDF 資訊</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label className="text-sm font-semibold">標題</Label>
                  <p className="text-sm text-gray-700">{pdf.title}</p>
                </div>
                <div>
                  <Label className="text-sm font-semibold">類科</Label>
                  <p className="text-sm text-gray-700">{pdf.category}</p>
                </div>
                {pdf.subject && (
                  <div>
                    <Label className="text-sm font-semibold">科目</Label>
                    <p className="text-sm text-gray-700">{pdf.subject}</p>
                  </div>
                )}
                {pdf.description && (
                  <div>
                    <Label className="text-sm font-semibold">描述</Label>
                    <p className="text-sm text-gray-700">{pdf.description}</p>
                  </div>
                )}
                <div>
                  <Label className="text-sm font-semibold">頁數</Label>
                  <p className="text-sm text-gray-700">{pdf.pageCount} 頁</p>
                </div>
                <div>
                  <Label className="text-sm font-semibold">檔案大小</Label>
                  <p className="text-sm text-gray-700">
                    {pdf.fileSize ? (pdf.fileSize / 1024 / 1024).toFixed(2) : '0'} MB
                  </p>
                </div>
                <div>
                  <Button className="w-full" onClick={() => window.open(pdf.fileUrl, "_blank")}>
                    <FileText className="w-4 h-4 mr-2" />
                    查看 PDF
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* 右側：智能功能 */}
          <div className="lg:col-span-2">
            <Tabs defaultValue="qa" className="w-full">
              <TabsList className="grid w-full grid-cols-4">
                <TabsTrigger value="qa">
                  <MessageCircle className="w-4 h-4 mr-2" />
                  問答
                </TabsTrigger>
                <TabsTrigger value="questions">
                  <FileQuestion className="w-4 h-4 mr-2" />
                  生成題目
                </TabsTrigger>
                <TabsTrigger value="summary">
                  <FileText className="w-4 h-4 mr-2" />
                  摘要
                </TabsTrigger>
                <TabsTrigger value="keypoints">
                  <Lightbulb className="w-4 h-4 mr-2" />
                  知識點
                </TabsTrigger>
              </TabsList>

              {/* 智能問答 */}
              <TabsContent value="qa">
                <Card>
                  <CardHeader>
                    <CardTitle>智能問答</CardTitle>
                    <CardDescription>基於 PDF 內容回答問題</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <Label htmlFor="question">問題</Label>
                      <Textarea
                        id="question"
                        value={question}
                        onChange={(e) => setQuestion(e.target.value)}
                        placeholder="輸入您的問題..."
                        rows={3}
                      />
                    </div>
                    <Button
                      onClick={handleAskQuestion}
                      disabled={askQuestionMutation.isPending}
                      className="w-full"
                    >
                      {askQuestionMutation.isPending && (
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      )}
                      提問
                    </Button>
                    {askQuestionMutation.data && (
                      <div className="mt-4 p-4 bg-blue-50 rounded-lg">
                        <Label className="text-sm font-semibold">答案：</Label>
                        <p className="text-sm text-gray-700 mt-2 whitespace-pre-wrap">
                          {String(askQuestionMutation.data.answer)}
                        </p>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* 生成題目 */}
              <TabsContent value="questions">
                <Card>
                  <CardHeader>
                    <CardTitle>自動生成練習題</CardTitle>
                    <CardDescription>基於 PDF 內容生成練習題</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <Label htmlFor="questionType">題目類型</Label>
                      <Select
                        value={questionType}
                        onValueChange={(value: any) => setQuestionType(value)}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="multiple_choice">多選題</SelectItem>
                          <SelectItem value="short_answer">簡答題</SelectItem>
                          <SelectItem value="essay">申論題</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="questionCount">題目數量</Label>
                      <Input
                        id="questionCount"
                        type="number"
                        min={1}
                        max={20}
                        value={questionCount}
                        onChange={(e) => setQuestionCount(parseInt(e.target.value) || 5)}
                      />
                    </div>
                    <div className="flex gap-2">
                      <Button
                        onClick={handleGenerateQuestions}
                        disabled={generateQuestionsMutation.isPending}
                        className="flex-1"
                      >
                        {generateQuestionsMutation.isPending && (
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        )}
                        生成題目
                      </Button>
                      <Button
                        onClick={handleAnalyzePdfType}
                        disabled={analyzePdfTypeMutation.isPending}
                        variant="outline"
                        className="flex-1"
                      >
                        {analyzePdfTypeMutation.isPending && (
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        )}
                        {!analyzePdfTypeMutation.isPending && (
                          <Lightbulb className="w-4 h-4 mr-2" />
                        )}
                        分析題目類型
                      </Button>
                      <Button
                        onClick={handleExtractQuestions}
                        disabled={extractQuestionsMutation.isPending}
                        variant="outline"
                        className="flex-1"
                      >
                        {extractQuestionsMutation.isPending && (
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        )}
                        {!extractQuestionsMutation.isPending && (
                          <FileQuestion className="w-4 h-4 mr-2" />
                        )}
                        自動拆解考題
                      </Button>
                      <Button
                        onClick={handleExtractPdfPages}
                        disabled={extractPdfPagesMutation.isPending}
                        variant="outline"
                        className="flex-1"
                      >
                        {extractPdfPagesMutation.isPending && (
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        )}
                        {!extractPdfPagesMutation.isPending && (
                          <FileText className="w-4 h-4 mr-2" />
                        )}
                        提取分頁內容
                      </Button>
                    </div>
                    {pdfType && (
                      <div className="mt-4 p-4 bg-muted rounded-lg">
                        <div className="flex items-center justify-between">
                          <div>
                            <Label className="text-sm font-semibold">
                              題目類型：
                              {pdfType === 'pure_text' && '🟢 純文字題目'}
                              {pdfType === 'with_tables' && '🟡 包含表格'}
                              {pdfType === 'with_professional_images' && '🔴 包含專業圖片'}
                            </Label>
                            <p className="text-sm text-muted-foreground mt-1">{pdfTypeReason}</p>
                          </div>
                        </div>
                      </div>
                    )}
                    {generateQuestionsMutation.data && (
                      <div className="mt-4 space-y-4">
                        <div className="flex items-center justify-between">
                          <Label className="text-sm font-semibold">
                            已生成 {generateQuestionsMutation.data.questions.length} 道題目
                          </Label>
                          <div className="flex gap-2">
                            <Button 
                              variant="default" 
                              size="sm" 
                              onClick={handleSaveToQuestionBank}
                              disabled={saveQuestionsMutation.isPending}
                            >
                              {saveQuestionsMutation.isPending && (
                                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                              )}
                              儲存到題目庫
                            </Button>
                            <Button variant="outline" size="sm" onClick={handleDownloadQuestions}>
                              <Download className="w-4 h-4 mr-2" />
                              下載 JSON
                            </Button>
                          </div>
                        </div>
                        <div className="space-y-4 max-h-96 overflow-y-auto">
                          {generateQuestionsMutation.data.questions.map((q: any, index: number) => (
                            <div key={index} className="p-4 bg-blue-50 rounded-lg">
                              <p className="font-semibold text-sm">
                                {index + 1}. {q.question}
                              </p>
                              {q.options && (
                                <ul className="mt-2 space-y-1 text-sm">
                                  {q.options.map((opt: string, i: number) => (
                                    <li key={i} className="text-gray-700">
                                      {opt}
                                    </li>
                                  ))}
                                </ul>
                              )}
                              <p className="mt-2 text-sm text-green-700">
                                <strong>答案：</strong>
                                {q.correctAnswer}
                              </p>
                              <p className="mt-1 text-sm text-gray-600">
                                <strong>解析：</strong>
                                {q.explanation}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* 內容摘要 */}
              <TabsContent value="summary">
                <Card>
                  <CardHeader>
                    <CardTitle>內容摘要</CardTitle>
                    <CardDescription>生成 PDF 內容的簡潔摘要</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <Button
                      onClick={handleGenerateSummary}
                      disabled={generateSummaryMutation.isPending}
                      className="w-full"
                    >
                      {generateSummaryMutation.isPending && (
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      )}
                      生成摘要
                    </Button>
                    {generateSummaryMutation.data && (
                      <div className="mt-4 p-4 bg-blue-50 rounded-lg">
                        <Label className="text-sm font-semibold">摘要：</Label>
                        <p className="text-sm text-gray-700 mt-2 whitespace-pre-wrap">
                          {String(generateSummaryMutation.data.summary)}
                        </p>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* 知識點提取 */}
              <TabsContent value="keypoints">
                <Card>
                  <CardHeader>
                    <CardTitle>知識點提取</CardTitle>
                    <CardDescription>提取 PDF 中的關鍵知識點</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <Button
                      onClick={handleExtractKeyPoints}
                      disabled={extractKeyPointsMutation.isPending}
                      className="w-full"
                    >
                      {extractKeyPointsMutation.isPending && (
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      )}
                      提取知識點
                    </Button>
                    {extractKeyPointsMutation.data && (
                      <div className="mt-4 space-y-3 max-h-96 overflow-y-auto">
                        {extractKeyPointsMutation.data.keyPoints.map((kp: any, index: number) => (
                          <div
                            key={index}
                            className={`p-4 rounded-lg ${
                              kp.importance === "high"
                                ? "bg-red-50 border-l-4 border-red-500"
                                : kp.importance === "medium"
                                ? "bg-yellow-50 border-l-4 border-yellow-500"
                                : "bg-blue-50 border-l-4 border-blue-500"
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <p className="font-semibold text-sm">{kp.title}</p>
                              <span
                                className={`text-xs px-2 py-1 rounded ${
                                  kp.importance === "high"
                                    ? "bg-red-100 text-red-700"
                                    : kp.importance === "medium"
                                    ? "bg-yellow-100 text-yellow-700"
                                    : "bg-blue-100 text-blue-700"
                                }`}
                              >
                                {kp.importance === "high"
                                  ? "高"
                                  : kp.importance === "medium"
                                  ? "中"
                                  : "低"}
                              </span>
                            </div>
                            <p className="text-sm text-gray-700 mt-2">{kp.content}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </div>
        </div>
      </div>
    </div>
  );
}
