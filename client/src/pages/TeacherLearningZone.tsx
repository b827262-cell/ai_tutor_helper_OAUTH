import { useState, useEffect } from "react";
import { useRoute } from "wouter";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Checkbox } from "@/components/ui/checkbox";
import { 
  BookOpen, 
  FileText, 
  Search, 
  Send, 
  Loader2,
  ChevronRight,
  MessageCircle
} from "lucide-react";

export default function TeacherLearningZone() {
  const [, params] = useRoute("/teacher-learning-zone/:teacherId");
  const teacherId = params?.teacherId ? parseInt(params.teacherId) : null;

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedMaterialIds, setSelectedMaterialIds] = useState<number[]>([]);
  const [message, setMessage] = useState("");
  const [chatHistory, setChatHistory] = useState<Array<{ 
    role: "user" | "assistant"; 
    content: string;
    sources?: Array<{ materialTitle: string; chapterTitle: string; content: string }>;
  }>>([]);

  // 獲取老師資訊
  const { data: teacher, isLoading: teacherLoading } = trpc.lectureTeachers.getById.useQuery(
    { id: teacherId! },
    { enabled: !!teacherId }
  );

  // 獲取該老師的所有教材
  const { data: materials, isLoading: materialsLoading } = trpc.teacherMaterials.list.useQuery(
    { teacherId: teacherId! },
    { enabled: !!teacherId }
  );

  // 篩選後的教材列表
  const filteredMaterials = materials?.filter((material) =>
    material.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
    material.fileName.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // 按類科分組教材
  const groupedMaterials = filteredMaterials?.reduce((acc, material) => {
    const subjectName = material.subjectName || "未分類";
    if (!acc[subjectName]) {
      acc[subjectName] = [];
    }
    acc[subjectName].push(material);
    return acc;
  }, {} as Record<string, typeof materials>);

  // 切換教材選擇
  const toggleMaterial = (materialId: number) => {
    setSelectedMaterialIds((prev) =>
      prev.includes(materialId)
        ? prev.filter((id) => id !== materialId)
        : [...prev, materialId]
    );
  };

  // 全選/取消全選
  const toggleSelectAll = () => {
    if (selectedMaterialIds.length === materials?.length) {
      setSelectedMaterialIds([]);
    } else {
      setSelectedMaterialIds(materials?.map((m) => m.id) || []);
    }
  };

  // AI 對話 mutation
  const chatMutation = trpc.materialContents.chat.useMutation();

  // 發送訊息
  const handleSendMessage = async () => {
    if (!message.trim() || !teacherId) return;

    const userMessage = message;
    setMessage("");

    // 添加用戶訊息到對話歷史
    setChatHistory((prev) => [
      ...prev,
      { role: "user", content: userMessage }
    ]);

    try {
      // 調用 AI 對話 API
      const response = await chatMutation.mutateAsync({
        teacherId,
        materialIds: selectedMaterialIds.length > 0 ? selectedMaterialIds : undefined,
        question: userMessage,
        conversationHistory: chatHistory,
      });

      // 添加 AI 回答到對話歷史（包含來源資訊）
      setChatHistory((prev) => [
        ...prev,
        { 
          role: "assistant", 
          content: response.answer,
          sources: response.sources 
        }
      ]);
    } catch (error) {
      console.error('對話錯誤:', error);
      setChatHistory((prev) => [
        ...prev,
        { role: "assistant", content: "抱歉，發生錯誤，請稍後再試。" }
      ]);
    }
  };

  if (teacherLoading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (!teacher) {
    return (
      <div className="flex items-center justify-center h-screen">
        <p className="text-muted-foreground">找不到該老師</p>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col">
      {/* 頂部標題 */}
      <div className="border-b bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <BookOpen className="h-6 w-6 text-blue-600" />
          <div>
            <h1 className="text-2xl font-bold">{teacher.name} - 學習專區</h1>
            {teacher.description && (
              <p className="text-sm text-muted-foreground">{teacher.description}</p>
            )}
          </div>
        </div>
      </div>

      {/* 主要內容區（左右分欄） */}
      <div className="flex-1 flex overflow-hidden">
        {/* 左側：教材列表 */}
        <div className="w-80 border-r bg-gray-50 flex flex-col">
          <div className="p-4 space-y-4">
            {/* 搜尋框 */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="搜尋教材/書籍..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>

            {/* 全選選項 */}
            <div className="flex items-center gap-2 p-3 bg-blue-50 rounded-lg border border-blue-200">
              <Checkbox
                id="select-all"
                checked={selectedMaterialIds.length === materials?.length && materials?.length > 0}
                onCheckedChange={toggleSelectAll}
              />
              <label
                htmlFor="select-all"
                className="text-sm font-medium cursor-pointer flex-1"
              >
                📚 全部學習 {materials?.length > 0 && `(${materials.length} 個教材)`}
              </label>
            </div>
          </div>

          {/* 教材列表 */}
          <ScrollArea className="flex-1 px-4">
            {materialsLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
              </div>
            ) : groupedMaterials && Object.keys(groupedMaterials).length > 0 ? (
              <div className="space-y-4 pb-4">
                {Object.entries(groupedMaterials).map(([subjectName, subjectMaterials]) => (
                  <div key={subjectName} className="space-y-2">
                    <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2">
                      <FileText className="h-4 w-4" />
                      {subjectName}
                    </h3>
                    <div className="space-y-1">
                      {subjectMaterials?.map((material) => (
                        <div
                          key={material.id}
                          className={`flex items-start gap-2 p-3 rounded-lg border cursor-pointer transition-colors ${
                            selectedMaterialIds.includes(material.id)
                              ? "bg-blue-50 border-blue-300"
                              : "bg-white border-gray-200 hover:bg-gray-50"
                          }`}
                          onClick={() => toggleMaterial(material.id)}
                        >
                          <Checkbox
                            checked={selectedMaterialIds.includes(material.id)}
                            onCheckedChange={() => toggleMaterial(material.id)}
                            className="mt-0.5"
                          />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">{material.title}</p>
                            <p className="text-xs text-muted-foreground">
                              {material.totalChunks} 個章節
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <FileText className="h-12 w-12 text-gray-300 mb-2" />
                <p className="text-sm text-muted-foreground">
                  {searchQuery ? "找不到符合的教材" : "該老師暫無教材"}
                </p>
              </div>
            )}
          </ScrollArea>
        </div>

        {/* 右側：對話區 */}
        <div className="flex-1 flex flex-col bg-white">
          {/* 對話記錄 */}
          <ScrollArea className="flex-1 p-6">
            {chatHistory.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-center">
                <MessageCircle className="h-16 w-16 text-gray-300 mb-4" />
                <p className="text-muted-foreground mb-6 max-w-md">
                  選擇左側的教材後，您可以針對教材內容提問。<br />
                  如果不選擇教材，AI 將搜尋所有教材內容。
                </p>

                {/* 常見問題 */}
                <div className="w-full max-w-2xl">
                  <h3 className="text-sm font-semibold mb-3 text-left">📌 常見問題</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {[
                      "什麼是管理學？",
                      "組織結構有哪些類型？",
                      "SWOT 分析怎麼做？",
                      "領導理論有哪些？"
                    ].map((question, index) => (
                      <Button
                        key={index}
                        variant="outline"
                        className="justify-start text-left h-auto py-3 px-4"
                        onClick={() => setMessage(question)}
                      >
                        <ChevronRight className="h-4 w-4 mr-2 flex-shrink-0" />
                        <span className="text-sm">{question}</span>
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {chatHistory.map((msg, index) => (
                  <div
                    key={index}
                    className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[80%] rounded-lg ${
                        msg.role === "user"
                          ? "bg-blue-600 text-white px-4 py-3"
                          : "bg-gray-50 text-gray-900 border border-gray-200"
                      }`}
                    >
                      <p className={`text-sm whitespace-pre-wrap ${
                        msg.role === "assistant" ? "px-4 py-3" : ""
                      }`}>{msg.content}</p>
                      
                      {/* 顯示來源資訊 */}
                      {msg.role === "assistant" && msg.sources && msg.sources.length > 0 && (
                        <div className="mt-3 pt-3 border-t border-gray-200 px-4 pb-3">
                          <div className="flex items-center gap-1 text-xs font-semibold text-gray-600 mb-2">
                            <FileText className="h-3 w-3" />
                            參考來源
                          </div>
                          <div className="space-y-2">
                            {msg.sources.map((source, idx) => (
                              <div 
                                key={idx} 
                                className="bg-white rounded-md p-2 border border-gray-200 text-xs"
                              >
                                <div className="flex items-start gap-2">
                                  <span className="flex-shrink-0 w-5 h-5 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-[10px] font-bold">
                                    {idx + 1}
                                  </span>
                                  <div className="flex-1 space-y-1">
                                    <div className="font-semibold text-gray-800">
                                      {source.materialTitle}
                                    </div>
                                    <div className="text-gray-600">
                                      {source.chapterTitle}
                                    </div>
                                    {source.content && (
                                      <div className="text-gray-500 line-clamp-2 mt-1">
                                        {source.content}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </ScrollArea>

          {/* 輸入框（固定在底部） */}
          <div className="border-t p-4 bg-white">
            <div className="flex gap-2">
              <Input
                placeholder="輸入您的問題..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                onKeyPress={(e) => e.key === "Enter" && !chatMutation.isLoading && handleSendMessage()}
                disabled={chatMutation.isLoading}
                className="flex-1"
              />
              <Button 
                onClick={handleSendMessage} 
                disabled={!message.trim() || chatMutation.isLoading}
              >
                {chatMutation.isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </Button>
            </div>
            {selectedMaterialIds.length > 0 && (
              <p className="text-xs text-muted-foreground mt-2">
                已選擇 {selectedMaterialIds.length} 個教材
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
