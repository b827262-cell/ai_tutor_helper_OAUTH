import { useState, useMemo } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BookOpen, GraduationCap, FileText, ArrowRight, Loader2, Search, Filter, Clock, ChevronRight } from "lucide-react";


export default function TeacherMaterialLearning() {
  const [, setLocation] = useLocation();
  
  const [selectedTeacherId, setSelectedTeacherId] = useState<number | null>(null);
  const [searchKeyword, setSearchKeyword] = useState("");
  const [selectedSubjectId, setSelectedSubjectId] = useState<number | null>(null);

  // 獲取所有老師和類科
  const { data: teachers, isLoading: teachersLoading } = trpc.lectureTeachers.list.useQuery();
  const { data: subjects, isLoading: subjectsLoading } = trpc.subjects.list.useQuery();
  // 獲取近期學習記錄
  const { data: recentTeachers } = trpc.materialConversations.getRecentTeachers.useQuery({ limit: 3 });

  // 篩選老師列表
  const filteredTeachers = useMemo(() => {
    if (!teachers) return [];
    
    let filtered = teachers;
    
    // 根據類科篩選
    if (selectedSubjectId) {
      filtered = filtered.filter(teacher => 
        teacher.subjects?.some(subject => subject.id === selectedSubjectId)
      );
    }
    
    // 根據搜尋關鍵字篩選
    if (searchKeyword.trim()) {
      const keyword = searchKeyword.toLowerCase();
      filtered = filtered.filter(teacher => 
        teacher.name.toLowerCase().includes(keyword) ||
        teacher.description?.toLowerCase().includes(keyword)
      );
    }
    
    return filtered;
  }, [teachers, selectedSubjectId, searchKeyword]);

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

      {/* 近期學習區塊 */}
      {recentTeachers && recentTeachers.length > 0 && (
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-3">
            <Clock className="h-5 w-5 text-orange-500" />
            <h2 className="text-lg font-semibold">近期學習</h2>
            <span className="text-sm text-muted-foreground">點擊可直接進入</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {recentTeachers.map((item) => (
              <button
                key={item.teacherId}
                onClick={() => setLocation(`/teacher-learning-zone/${item.teacherId}`)}
                className="flex items-center gap-3 p-4 bg-white border-2 border-orange-100 hover:border-orange-400 hover:bg-orange-50 rounded-xl transition-all text-left group shadow-sm"
              >
                <div className="flex-shrink-0 w-10 h-10 bg-orange-100 rounded-full flex items-center justify-center">
                  <BookOpen className="h-5 w-5 text-orange-600" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900 truncate">{item.teacherName}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {new Date(item.lastUsedAt).toLocaleDateString('zh-TW', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 text-orange-400 group-hover:translate-x-1 transition-transform flex-shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>選擇學習教材</CardTitle>
          <CardDescription>
            請依序選擇老師、類科和教材，系統將根據該老師的講義內容為您解答問題
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* 篩選區域 */}
          <div className="space-y-4 p-4 bg-gray-50 rounded-lg border">
            <div className="flex items-center gap-2 text-sm font-medium text-gray-700">
              <Filter className="h-4 w-4" />
              篩選老師
            </div>
            
            {/* 類科篩選 */}
            <div className="space-y-2">
              <label className="text-sm text-gray-600">依類科篩選（可選）</label>
              <Select
                value={selectedSubjectId?.toString() || "all"}
                onValueChange={(value) => setSelectedSubjectId(value === "all" ? null : parseInt(value))}
                disabled={subjectsLoading}
              >
                <SelectTrigger>
                  <SelectValue placeholder="所有類科" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">所有類科</SelectItem>
                  {subjects?.map((subject) => (
                    <SelectItem key={subject.id} value={subject.id.toString()}>
                      {subject.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            
            {/* 搜尋框 */}
            <div className="space-y-2">
              <label className="text-sm text-gray-600">搜尋老師名稱（可選）</label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                <Input
                  type="text"
                  placeholder="輸入老師名稱..."
                  value={searchKeyword}
                  onChange={(e) => setSearchKeyword(e.target.value)}
                  className="pl-10"
                />
              </div>
            </div>
            
            {/* 篩選結果提示 */}
            <div className="text-xs text-gray-500">
              找到 {filteredTeachers.length} 位老師
            </div>
          </div>

          {/* 步驟 1: 選擇老師 */}
          <div className="space-y-2">
            <label className="text-sm font-medium flex items-center gap-2">
              <span className="flex items-center justify-center w-6 h-6 rounded-full bg-blue-600 text-white text-xs">1</span>
              選擇老師
            </label>
            <Select
              value={selectedTeacherId?.toString() || ""}
              onValueChange={(value) => setSelectedTeacherId(parseInt(value))}
              disabled={teachersLoading || filteredTeachers.length === 0}
            >
              <SelectTrigger>
                <SelectValue placeholder={
                  teachersLoading ? "載入中..." : 
                  filteredTeachers.length === 0 ? "沒有符合條件的老師" : 
                  "請選擇老師"
                } />
              </SelectTrigger>
              <SelectContent>
                {filteredTeachers.map((teacher) => (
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
