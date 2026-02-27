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
  const [selectedSubjectId, setSelectedSubjectId] = useState<number | null>(null);
  const [selectedMaterialId, setSelectedMaterialId] = useState<number | null>(null);

  // 獲取所有老師
  const { data: teachers, isLoading: teachersLoading } = trpc.lectureTeachers.list.useQuery();
  
  // 獲取所有類科
  const { data: subjects, isLoading: subjectsLoading } = trpc.subjects.list.useQuery();
  
  // 獲取講義列表（根據老師和類科篩選）
  const { data: materials, isLoading: materialsLoading } = trpc.teacherMaterials.list.useQuery(
    {
      teacherId: selectedTeacherId || undefined,
      subjectId: selectedSubjectId || undefined,
    },
    {
      enabled: !!selectedTeacherId && !!selectedSubjectId,
    }
  );

  const handleStartLearning = () => {
    if (!selectedTeacherId || !selectedSubjectId || !selectedMaterialId) {
      alert("請選擇老師、類科和教材後再開始學習");
      return;
    }

    // 跳轉到教材對話頁面
    setLocation(`/teacher-material-chat?teacherId=${selectedTeacherId}&subjectId=${selectedSubjectId}&materialId=${selectedMaterialId}`);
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
              onValueChange={(value) => {
                setSelectedTeacherId(parseInt(value));
                setSelectedSubjectId(null);
                setSelectedMaterialId(null);
              }}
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

          {/* 步驟 2: 選擇類科 */}
          <div className="space-y-2">
            <label className="text-sm font-medium flex items-center gap-2">
              <span className="flex items-center justify-center w-6 h-6 rounded-full bg-blue-600 text-white text-xs">2</span>
              選擇類科
            </label>
            <Select
              value={selectedSubjectId?.toString() || ""}
              onValueChange={(value) => {
                setSelectedSubjectId(parseInt(value));
                setSelectedMaterialId(null);
              }}
              disabled={!selectedTeacherId || subjectsLoading}
            >
              <SelectTrigger>
                <SelectValue placeholder={!selectedTeacherId ? "請先選擇老師" : subjectsLoading ? "載入中..." : "請選擇類科"} />
              </SelectTrigger>
              <SelectContent>
                {subjects?.map((subject) => (
                  <SelectItem key={subject.id} value={subject.id.toString()}>
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4" />
                      {subject.name}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* 步驟 3: 選擇教材 */}
          <div className="space-y-2">
            <label className="text-sm font-medium flex items-center gap-2">
              <span className="flex items-center justify-center w-6 h-6 rounded-full bg-blue-600 text-white text-xs">3</span>
              選擇教材
            </label>
            <Select
              value={selectedMaterialId?.toString() || ""}
              onValueChange={(value) => setSelectedMaterialId(parseInt(value))}
              disabled={!selectedTeacherId || !selectedSubjectId || materialsLoading}
            >
              <SelectTrigger>
                <SelectValue placeholder={
                  !selectedTeacherId || !selectedSubjectId
                    ? "請先選擇老師和類科"
                    : materialsLoading
                    ? "載入中..."
                    : materials && materials.length === 0
                    ? "此老師暫無該類科的教材"
                    : "請選擇教材"
                } />
              </SelectTrigger>
              <SelectContent>
                {materials?.map((material) => (
                  <SelectItem key={material.id} value={material.id.toString()}>
                    <div className="flex flex-col">
                      <span>{material.title}</span>
                      <span className="text-xs text-muted-foreground">
                        {material.totalChunks} 個章節 · {material.fileName}
                      </span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* 開始學習按鈕 */}
          <div className="pt-4">
            <Button
              onClick={handleStartLearning}
              disabled={!selectedTeacherId || !selectedSubjectId || !selectedMaterialId}
              className="w-full"
              size="lg"
            >
              {materialsLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  載入中...
                </>
              ) : (
                <>
                  開始學習
                  <ArrowRight className="ml-2 h-4 w-4" />
                </>
              )}
            </Button>
          </div>

          {/* 提示訊息 */}
          {selectedTeacherId && selectedSubjectId && selectedMaterialId && (
            <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
              <p className="text-sm text-blue-800">
                <strong>提示：</strong>進入學習頁面後，您可以：
              </p>
              <ul className="text-sm text-blue-700 mt-2 space-y-1 list-disc list-inside">
                <li>瀏覽教材的章節結構</li>
                <li>針對教材內容提問，AI 會根據該老師的講義回答</li>
                <li>查看對話記錄，方便複習</li>
              </ul>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
