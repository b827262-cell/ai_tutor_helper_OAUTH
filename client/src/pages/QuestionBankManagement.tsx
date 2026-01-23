import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Search, Plus, Edit, Trash2, FileDown, BookOpen, Home } from "lucide-react";
import { useLocation } from "wouter";

export function QuestionBankManagement() {
  const [, setLocation] = useLocation();
  const [searchKeyword, setSearchKeyword] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string | undefined>();
  const [selectedDifficulty, setSelectedDifficulty] = useState<"easy" | "medium" | "hard" | undefined>();
  const [selectedType, setSelectedType] = useState<"multiple_choice" | "short_answer" | "essay" | undefined>();
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<any>(null);

  // 獲取題目列表
  const { data: questions, isLoading, refetch } = trpc.questionBank.listQuestions.useQuery({
    category: selectedCategory,
    difficulty: selectedDifficulty,
    type: selectedType,
  });

  // 刪除題目 mutation
  const deleteQuestionMutation = trpc.questionBank.deleteQuestion.useMutation({
    onSuccess: () => {
      toast.success("刪除成功");
      refetch();
    },
    onError: (error) => {
      toast.error(`刪除失敗：${error.message}`);
    },
  });

  // 更新題目 mutation
  const updateQuestionMutation = trpc.questionBank.updateQuestion.useMutation({
    onSuccess: () => {
      toast.success("更新成功");
      setIsEditDialogOpen(false);
      setEditingQuestion(null);
      refetch();
    },
    onError: (error) => {
      toast.error(`更新失敗：${error.message}`);
    },
  });

  // 處理刪除
  const handleDelete = (id: number) => {
    if (confirm("確定要刪除這個題目嗎？")) {
      deleteQuestionMutation.mutate({ id });
    }
  };

  // 處理編輯
  const handleEdit = (question: any) => {
    setEditingQuestion(question);
    setIsEditDialogOpen(true);
  };

  // 處理更新提交
  const handleUpdateSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingQuestion) return;

    updateQuestionMutation.mutate({
      id: editingQuestion.id,
      question: editingQuestion.question,
      type: editingQuestion.type,
      options: editingQuestion.options,
      correctAnswer: editingQuestion.correctAnswer,
      explanation: editingQuestion.explanation,
      category: editingQuestion.category,
      difficulty: editingQuestion.difficulty,
    });
  };

  // 匯出為 JSON
  const handleExportJSON = () => {
    if (!questions || questions.length === 0) {
      toast.error("沒有題目可匯出");
      return;
    }

    const dataStr = JSON.stringify(questions, null, 2);
    const dataBlob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(dataBlob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `question_bank_${new Date().toISOString().split('T')[0]}.json`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("匯出成功");
  };

  // 篩選後的題目列表
  const filteredQuestions = questions?.filter((q) => {
    if (!searchKeyword) return true;
    return (
      q.question.toLowerCase().includes(searchKeyword.toLowerCase()) ||
      q.correctAnswer.toLowerCase().includes(searchKeyword.toLowerCase())
    );
  });

  // 難度顯示文字
  const getDifficultyText = (difficulty: string) => {
    switch (difficulty) {
      case "easy": return "簡單";
      case "medium": return "中等";
      case "hard": return "困難";
      default: return difficulty;
    }
  };

  // 題目類型顯示文字
  const getTypeText = (type: string) => {
    switch (type) {
      case "multiple_choice": return "多選題";
      case "short_answer": return "簡答題";
      case "essay": return "申論題";
      default: return type;
    }
  };

  return (
    <div className="container mx-auto py-8">
      <div className="flex justify-between items-center mb-6">
        <div className="flex items-center gap-4">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setLocation("/")}
            title="返回首頁"
          >
            <Home className="w-5 h-5" />
          </Button>
          <div>
            <h1 className="text-3xl font-bold">題目庫管理</h1>
            <p className="text-muted-foreground mt-2">管理和瀏覽所有儲存的題目</p>
          </div>
        </div>
        <Button onClick={handleExportJSON} variant="outline">
          <FileDown className="w-4 h-4 mr-2" />
          匯出 JSON
        </Button>
      </div>

      {/* 搜尋和篩選 */}
      <div className="flex gap-4 mb-6 flex-wrap">
        <div className="flex-1 min-w-[200px] relative">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="搜尋題目內容..."
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
            className="pl-10"
          />
        </div>
        <Select value={selectedCategory} onValueChange={(value) => setSelectedCategory(value === "all" ? undefined : value)}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="所有類科" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">所有類科</SelectItem>
            <SelectItem value="法律">法律</SelectItem>
            <SelectItem value="會計">會計</SelectItem>
            <SelectItem value="數理">數理</SelectItem>
            <SelectItem value="醫護">醫護</SelectItem>
            <SelectItem value="其他">其他</SelectItem>
          </SelectContent>
        </Select>
        <Select value={selectedDifficulty} onValueChange={(value) => setSelectedDifficulty(value === "all" ? undefined : value as any)}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="所有難度" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">所有難度</SelectItem>
            <SelectItem value="easy">簡單</SelectItem>
            <SelectItem value="medium">中等</SelectItem>
            <SelectItem value="hard">困難</SelectItem>
          </SelectContent>
        </Select>
        <Select value={selectedType} onValueChange={(value) => setSelectedType(value === "all" ? undefined : value as any)}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="所有類型" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">所有類型</SelectItem>
            <SelectItem value="multiple_choice">多選題</SelectItem>
            <SelectItem value="short_answer">簡答題</SelectItem>
            <SelectItem value="essay">申論題</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* 題目列表 */}
      {isLoading ? (
        <div className="text-center py-12">載入中...</div>
      ) : filteredQuestions && filteredQuestions.length > 0 ? (
        <div className="grid gap-4">
          {filteredQuestions.map((question) => (
            <Card key={question.id}>
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-xs px-2 py-1 rounded-full bg-blue-100 text-blue-700">
                        {getTypeText(question.type)}
                      </span>
                      <span className={`text-xs px-2 py-1 rounded-full ${
                        question.difficulty === 'easy' ? 'bg-green-100 text-green-700' :
                        question.difficulty === 'medium' ? 'bg-yellow-100 text-yellow-700' :
                        'bg-red-100 text-red-700'
                      }`}>
                        {getDifficultyText(question.difficulty)}
                      </span>
                      {question.category && (
                        <span className="text-xs px-2 py-1 rounded-full bg-purple-100 text-purple-700">
                          {question.category}
                        </span>
                      )}
                    </div>
                    <CardTitle className="text-lg">{question.question}</CardTitle>
                    <CardDescription className="mt-2">
                      正確答案：{question.correctAnswer}
                    </CardDescription>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleEdit(question)}
                    >
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDelete(question.id)}
                      disabled={deleteQuestionMutation.isPending}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              {question.explanation && (
                <CardContent>
                  <p className="text-sm text-muted-foreground">
                    <strong>解析：</strong>{question.explanation}
                  </p>
                </CardContent>
              )}
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="py-12 text-center">
            <BookOpen className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <p className="text-muted-foreground">尚無題目</p>
          </CardContent>
        </Card>
      )}

      {/* 編輯對話框 */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>編輯題目</DialogTitle>
            <DialogDescription>修改題目的內容和設定</DialogDescription>
          </DialogHeader>
          {editingQuestion && (
            <form onSubmit={handleUpdateSubmit}>
              <div className="space-y-4">
                <div>
                  <Label htmlFor="question">題目內容</Label>
                  <Textarea
                    id="question"
                    value={editingQuestion.question}
                    onChange={(e) => setEditingQuestion({ ...editingQuestion, question: e.target.value })}
                    rows={3}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="correctAnswer">正確答案</Label>
                  <Textarea
                    id="correctAnswer"
                    value={editingQuestion.correctAnswer}
                    onChange={(e) => setEditingQuestion({ ...editingQuestion, correctAnswer: e.target.value })}
                    rows={2}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="explanation">解析</Label>
                  <Textarea
                    id="explanation"
                    value={editingQuestion.explanation || ""}
                    onChange={(e) => setEditingQuestion({ ...editingQuestion, explanation: e.target.value })}
                    rows={3}
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="difficulty">難度</Label>
                    <Select
                      value={editingQuestion.difficulty}
                      onValueChange={(value) => setEditingQuestion({ ...editingQuestion, difficulty: value })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="easy">簡單</SelectItem>
                        <SelectItem value="medium">中等</SelectItem>
                        <SelectItem value="hard">困難</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="category">類科</Label>
                    <Input
                      id="category"
                      value={editingQuestion.category || ""}
                      onChange={(e) => setEditingQuestion({ ...editingQuestion, category: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <DialogFooter className="mt-6">
                <Button type="button" variant="outline" onClick={() => setIsEditDialogOpen(false)}>
                  取消
                </Button>
                <Button type="submit" disabled={updateQuestionMutation.isPending}>
                  {updateQuestionMutation.isPending ? "更新中..." : "更新"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
