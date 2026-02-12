import { useState } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, CheckCircle2, Trash2, BookOpen } from "lucide-react";


export default function QuizWrongQuestions() {
  const [, setLocation] = useLocation();

  const [selectedCategoryId, setSelectedCategoryId] = useState<number | undefined>(undefined);

  // 獲取類科列表
  const { data: categoriesData } = trpc.knowledgeLearning.listCategories.useQuery();
  const categories = categoriesData?.categories || [];

  // 獲取錯題列表
  const { data: wrongQuestionsData, refetch } = trpc.knowledgeLearning.getQuizWrongQuestions.useQuery(
    { categoryId: selectedCategoryId },
    { refetchOnMount: true }
  );
  const wrongQuestions = wrongQuestionsData?.wrongQuestions || [];

  // 標記已學會
  const markMasteredMutation = trpc.knowledgeLearning.markQuizWrongQuestionMastered.useMutation({
    onSuccess: () => {
      alert("✅ 已標記為已學會");
      refetch();
    },
    onError: (error) => {
      alert(`❌ 標記失敗：${error.message}`);
    },
  });

  // 刪除錯題
  const deleteMutation = trpc.knowledgeLearning.deleteQuizWrongQuestion.useMutation({
    onSuccess: () => {
      alert("✅ 已刪除");
      refetch();
    },
    onError: (error) => {
      alert(`❌ 刪除失敗：${error.message}`);
    },
  });

  const handleMarkMastered = (questionId: number) => {
    markMasteredMutation.mutate({ questionId });
  };

  const handleDelete = (questionId: number) => {
    if (confirm("確定要刪除這道錯題嗎？")) {
      deleteMutation.mutate({ questionId });
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-50 p-6">
      <div className="max-w-5xl mx-auto">
        {/* 頂部導航 */}
        <div className="flex items-center justify-between mb-6">
          <Button
            variant="ghost"
            onClick={() => setLocation("/student")}
            className="gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            返回智能專區
          </Button>
        </div>

        {/* 頁面標題 */}
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">錯題集</h1>
          <p className="text-gray-600">
            複習答錯的題目，標記已學會的題目將從列表中移除
          </p>
        </div>

        {/* 類科篩選 */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="text-lg">篩選條件</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium text-gray-700">類科：</label>
              <Select
                value={selectedCategoryId?.toString() || "all"}
                onValueChange={(value) => {
                  setSelectedCategoryId(value === "all" ? undefined : parseInt(value));
                }}
              >
                <SelectTrigger className="w-64">
                  <SelectValue placeholder="選擇類科" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部類科</SelectItem>
                  {categories.map((category) => (
                    <SelectItem key={category.id} value={category.id.toString()}>
                      {category.displayName || category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="text-sm text-gray-600">
                共 {wrongQuestions.length} 道錯題
              </span>
            </div>
          </CardContent>
        </Card>

        {/* 錯題列表 */}
        {wrongQuestions.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center">
              <BookOpen className="w-16 h-16 text-gray-300 mx-auto mb-4" />
              <p className="text-gray-500 text-lg">
                {selectedCategoryId ? "該類科沒有錯題" : "目前沒有錯題"}
              </p>
              <p className="text-gray-400 text-sm mt-2">
                繼續努力學習吧！
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {wrongQuestions.map((wrongQuestion, index) => {
              const question = wrongQuestion.questionData;
              const optionKeys = ["A", "B", "C", "D"];
              const userAnswerKey = optionKeys[wrongQuestion.userAnswer];

              return (
                <Card key={wrongQuestion.id} className="border-l-4 border-l-red-500">
                  <CardHeader>
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="text-xs font-medium text-gray-500">
                            {wrongQuestion.chapterTitle}
                          </span>
                          <span className="text-xs text-gray-400">
                            {new Date(wrongQuestion.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        <CardTitle className="text-base font-medium">
                          {index + 1}. {question.question}
                        </CardTitle>
                      </div>
                      <div className="flex gap-2 ml-4">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleMarkMastered(wrongQuestion.id)}
                          disabled={markMasteredMutation.isPending}
                          className="gap-1"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          已學會
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDelete(wrongQuestion.id)}
                          disabled={deleteMutation.isPending}
                          className="gap-1 text-red-600 hover:text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="w-4 h-4" />
                          刪除
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {/* 選項 */}
                    <div className="space-y-2 mb-4">
                      {question.options.map((option: any, optIndex: number) => {
                        const optionKey = optionKeys[optIndex];
                        const isCorrect = optionKey === wrongQuestion.correctAnswer;
                        const isUserAnswer = optionKey === userAnswerKey;

                        return (
                          <div
                            key={optIndex}
                            className={`p-3 rounded-lg border-2 ${
                              isCorrect
                                ? "bg-green-50 border-green-500"
                                : isUserAnswer
                                ? "bg-red-50 border-red-500"
                                : "bg-gray-50 border-gray-200"
                            }`}
                          >
                            <div className="flex items-start gap-2">
                              <span className="font-medium text-sm">
                                {optionKey}.
                              </span>
                              <span className="flex-1 text-sm">{option.text}</span>
                              {isCorrect && (
                                <span className="text-xs font-medium text-green-700 bg-green-100 px-2 py-1 rounded">
                                  正確答案
                                </span>
                              )}
                              {isUserAnswer && !isCorrect && (
                                <span className="text-xs font-medium text-red-700 bg-red-100 px-2 py-1 rounded">
                                  你的答案
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* 解析 */}
                    {question.explanation && (
                      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                        <h4 className="text-sm font-semibold text-blue-900 mb-2">
                          📖 解析
                        </h4>
                        <p className="text-sm text-blue-800 whitespace-pre-wrap">
                          {question.explanation}
                        </p>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
