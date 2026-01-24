import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { BookOpen, Clock, Target, ArrowLeft } from "lucide-react";
import { useLocation } from "wouter";

export default function ExamPractice() {
  const [, setLocation] = useLocation();
  const [subject, setSubject] = useState<string>("");
  const [questionCount, setQuestionCount] = useState<string>("10");
  const [difficulty, setDifficulty] = useState<string>("medium");

  const handleStartExam = () => {
    if (!subject) {
      alert("請選擇科目");
      return;
    }
    // TODO: 實現開始考試邏輯
    alert(`開始考試：${subject}，題數：${questionCount}，難度：${difficulty}`);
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
              選擇你想練習的科目、題目數量和難度
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* 科目選擇 */}
            <div className="space-y-2">
              <Label htmlFor="subject">科目</Label>
              <Select value={subject} onValueChange={setSubject}>
                <SelectTrigger id="subject">
                  <SelectValue placeholder="請選擇科目" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="law">法律</SelectItem>
                  <SelectItem value="politics">政治</SelectItem>
                  <SelectItem value="economics">經濟</SelectItem>
                  <SelectItem value="management">管理</SelectItem>
                  <SelectItem value="accounting">會計</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* 題目數量 */}
            <div className="space-y-2">
              <Label htmlFor="questionCount">題目數量</Label>
              <Select value={questionCount} onValueChange={setQuestionCount}>
                <SelectTrigger id="questionCount">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10 題</SelectItem>
                  <SelectItem value="20">20 題</SelectItem>
                  <SelectItem value="30">30 題</SelectItem>
                  <SelectItem value="50">50 題</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* 難度選擇 */}
            <div className="space-y-2">
              <Label htmlFor="difficulty">難度</Label>
              <Select value={difficulty} onValueChange={setDifficulty}>
                <SelectTrigger id="difficulty">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="easy">簡單</SelectItem>
                  <SelectItem value="medium">中等</SelectItem>
                  <SelectItem value="hard">困難</SelectItem>
                  <SelectItem value="mixed">混合</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* 開始考試按鈕 */}
            <Button 
              className="w-full" 
              size="lg"
              onClick={handleStartExam}
            >
              <Target className="w-4 h-4 mr-2" />
              開始練習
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
                <div className="text-2xl font-bold">0</div>
                <p className="text-xs text-muted-foreground mt-1">
                  <Clock className="w-3 h-3 inline mr-1" />
                  尚未開始練習
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">平均正確率</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">--</div>
                <p className="text-xs text-muted-foreground mt-1">
                  開始練習後顯示
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">累計題數</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">0</div>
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
