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
  MessageCircle,
  MessageSquare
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

  // 獲取常見問題列表
  const { data: faqs, isLoading: faqsLoading } = trpc.materialContents.getFAQs.useQuery(
    { teacherId: teacherId!, limit: 20 },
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
    if (!message.trim() || !teacherId || chatMutation.isPending) return;

    const userMessage = message;
    setMessage("");

    // 添加用戶訊息到對話歷史
    setChatHistory((prev) => [
      ...prev,
      { role: "user", content: userMessage }
    ]);

    // 添加 AI 思考中的占位符
    setChatHistory((prev) => [
      ...prev,
      { role: "assistant", content: "__LOADING__" }
    ]);

    try {
      // 調用 AI 對話 API
      const response = await chatMutation.mutateAsync({
        teacherId,
        materialIds: selectedMaterialIds.length > 0 ? selectedMaterialIds : undefined,
        question: userMessage,
        conversationHistory: chatHistory,
      });

      // 替換載入占位符為實際回答
      setChatHistory((prev) => {
        const newHistory = [...prev];
        newHistory[newHistory.length - 1] = {
          role: "assistant",
          content: response.answer,
          sources: response.sources
        };
        return newHistory;
      });
    } catch (error) {
      console.error('對話錯誤:', error);
      // 替換載入占位符為錯誤訊息
      setChatHistory((prev) => {
        const newHistory = [...prev];
        newHistory[newHistory.length - 1] = {
          role: "assistant",
          content: "抱歉，發生錯誤，請稍後再試。"
        };
        return newHistory;
      });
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
            <h1 className="text-2xl font-bold">
              {teacher.subjects && teacher.subjects.length > 0 
                ? `${teacher.subjects[0].name}(${teacher.name})` 
                : teacher.name} - 學習專區
            </h1>
            {teacher.description && (
              <p className="text-sm text-muted-foreground">{teacher.description}</p>
            )}
          </div>
        </div>
      </div>

      {/* 主要內容區（左右分欄） */}
      <div className="flex-1 flex overflow-hidden">
        {/* 左側：常見問題列表 */}
        <div className="w-80 border-r bg-gray-50 flex flex-col overflow-hidden">
          <div className="p-4">
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-blue-600" />
              常見問題
            </h2>
            <p className="text-xs text-muted-foreground mt-1">
              點擊問題快速獲得答案
            </p>
          </div>

          {/* 常見問題列表 */}
          <ScrollArea className="flex-1 h-0 px-4">
            {faqsLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
              </div>
            ) : faqs && faqs.length > 0 ? (
              <div className="space-y-2 pb-4">
                {faqs.map((faq, index) => (
                  <div
                    key={faq.id}
                    className="p-3 bg-white rounded-lg border border-gray-200 hover:bg-blue-50 hover:border-blue-300 cursor-pointer transition-colors"
                    onClick={() => {
                      setMessage(faq.question);
                      // 直接顯示答案（從快取讀取）
                      setChatHistory((prev) => [
                        ...prev,
                        { role: "user", content: faq.question },
                        { role: "assistant", content: faq.answer }
                      ]);
                      setMessage("");
                    }}
                  >
                    <div className="flex items-start gap-2">
                      <span className="text-xs font-semibold text-blue-600 mt-0.5">Q{index + 1}</span>
                      <p className="text-sm text-gray-700 flex-1">{faq.question}</p>
                    </div>
                    {faq.hitCount > 0 && (
                      <p className="text-xs text-muted-foreground mt-1 ml-5">
                        🔥 {faq.hitCount} 人問過
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <MessageSquare className="h-12 w-12 text-gray-300 mb-2" />
                <p className="text-sm text-muted-foreground">
                  暫無常見問題
                </p>
              </div>
            )}
          </ScrollArea>
        </div>

        {/* 右側：對話區 */}
        <div className="flex-1 flex flex-col bg-white">
          {/* 對話記錄 */}
          <ScrollArea className="flex-1 h-0 p-6">
            {chatHistory.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-center">
                <MessageCircle className="h-16 w-16 text-gray-300 mb-4" />
                <p className="text-muted-foreground mb-6 max-w-md">
                  歡迎使用教材學習專區！<br />
                  可先參考左邊的常見問題，或直接輸入您的問題。
                </p>

                {/* 熱門問題（隨機 4 則） */}
                {faqs && faqs.length > 0 && (
                  <div className="w-full max-w-2xl">
                    <h3 className="text-sm font-semibold mb-3 text-left">🔥 熱門問題</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {faqs
                        .sort(() => Math.random() - 0.5) // 隨機排序
                        .slice(0, 4) // 取前 4 個
                        .map((faq) => (
                          <Button
                            key={faq.id}
                            variant="outline"
                            className="justify-start text-left h-auto py-3 px-4"
                            onClick={() => {
                              // 直接顯示答案（從快取讀取）
                              setChatHistory([
                                { role: "user", content: faq.question },
                                { role: "assistant", content: faq.answer }
                              ]);
                            }}
                          >
                            <ChevronRight className="h-4 w-4 mr-2 flex-shrink-0" />
                            <span className="text-sm">{faq.question}</span>
                          </Button>
                        ))}
                    </div>
                  </div>
                )}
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
                      {msg.content === "__LOADING__" ? (
                        <div className="flex items-center gap-2 px-4 py-3">
                          <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                          <span className="text-sm text-muted-foreground">AI 思考中...</span>
                        </div>
                      ) : (
                        <p className={`text-sm whitespace-pre-wrap ${
                          msg.role === "assistant" ? "px-4 py-3" : ""
                        }`}>{msg.content}</p>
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
