import { useState } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BookOpen, GraduationCap, FileText, ArrowRight, Loader2 } from "lucide-react";


export default function TeacherMaterialLearning() {
  const [, setLocation] = useLocation();
  
  const [selectedTeacherId, setSelectedTeacherId] = useState<number | null>(null);

  // 獲取所有老師
  const { data: teachers, isLoading: teachersLoading } = trpc.lectureTeachers.list.useQuery();

  const handleEnterLearningZone = () => {
    if (!selectedTeacherId) {
      alert("請選擇老師後再進入學習專區");
      return;
    }

    // 跳轉到學習專區頁面
    setLocation(`/teacher-learning-zone/${selectedTeacherId}`);
  };

  return (
    <div className="container mx-auto py-8 px-4 max-w-4xl">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2 flex items-center gap-2">
          <GraduationCap className="h-8 w-8 text-blue-600" />
          教材學習專區
        </h1>
        <p className="text-muted-foreground">
          選擇老師和教材，開始對話式學習之旅
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>選擇學習教材</CardTitle>
          <CardDescription>
            請依序選擇老師、類科和教材，系統將根據該老師的講義內容為您解答問題
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* 步驟 1: 選擇老師 */}
          <div className="space-y-2">
            <label className="text-sm font-medium flex items-center gap-2">
              <span className="flex items-center justify-center w-6 h-6 rounded-full bg-blue-600 text-white text-xs">1</span>
              選擇老師
            </label>
            <Select
              value={selectedTeacherId?.toString() || ""}
              onValueChange={(value) => setSelectedTeacherId(parseInt(value))}
              disabled={teachersLoading}
            >
              <SelectTrigger>
                <SelectValue placeholder={teachersLoading ? "載入中..." : "請選擇老師"} />
              </SelectTrigger>
              <SelectContent>
                {teachers?.map((teacher) => (
                  <SelectItem key={teacher.id} value={teacher.id.toString()}>
                    <div className="flex items-center gap-2">
                      <BookOpen className="h-4 w-4" />
                      {teacher.name}
                      {teacher.description && (
                        <span className="text-xs text-muted-foreground">- {teacher.description}</span>
                      )}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* 進入學習專區按鈕 */}
          <div className="pt-4">
            <Button
              onClick={handleEnterLearningZone}
              disabled={!selectedTeacherId}
              className="w-full"
              size="lg"
            >
              {teachersLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  載入中...
                </>
              ) : (
                <>
                  進入學習專區
                  <ArrowRight className="ml-2 h-4 w-4" />
                </>
              )}
            </Button>
          </div>

          {/* 提示訊息 */}
          {selectedTeacherId && (
            <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
              <p className="text-sm text-blue-800">
                <strong>提示：</strong>進入學習專區後，您可以：
              </p>
              <ul className="text-sm text-blue-700 mt-2 space-y-1 list-disc list-inside">
                <li>瀏覽該老師的所有教材和書籍</li>
                <li>選擇單一教材或全部學習</li>
                <li>與 AI 對話，根據教材內容提問</li>
                <li>查看常見問題，快速學習</li>
              </ul>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
