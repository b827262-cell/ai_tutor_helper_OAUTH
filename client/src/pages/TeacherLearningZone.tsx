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
  MessageSquare,
  ChevronLeft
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
  const [expandedMaterialIds, setExpandedMaterialIds] = useState<number[]>([]);
  const [currentHotQuestionIndex, setCurrentHotQuestionIndex] = useState(0);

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

  // 獲取常見問題列表（按教材分組）
  const { data: faqData, isLoading: faqsLoading } = trpc.materialContents.getFAQsByTeacher.useQuery(
    { teacherId: teacherId! },
    { enabled: !!teacherId }
  );

  // 自動輪播功能：每 5 秒切換
  useEffect(() => {
    if (!faqData?.topFAQs || faqData.topFAQs.length <= 1) return;
    
    const interval = setInterval(() => {
      setCurrentHotQuestionIndex((prev) => 
        prev === faqData.topFAQs.length - 1 ? 0 : prev + 1
      );
    }, 5000);

    return () => clearInterval(interval);
  }, [faqData]);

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

  // 切換教材展開狀態
  const toggleExpand = (materialId: number) => {
    setExpandedMaterialIds((prev) =>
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

    try {
      const response = await chatMutation.mutateAsync({
        teacherId,
        materialIds: selectedMaterialIds,
        message: userMessage,
      });

      // 添加 AI 回應到對話歷史
      setChatHistory((prev) => [
        ...prev,
        { 
          role: "assistant", 
          content: response.answer,
          sources: response.sources 
        }
      ]);
    } catch (error) {
      console.error("對話錯誤:", error);
      setChatHistory((prev) => [
        ...prev,
        { 
          role: "assistant", 
          content: "抱歉，發生錯誤。請稍後再試。" 
        }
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
        <p className="text-muted-foreground">找不到老師資訊</p>
      </div>
    );
  }

  const subjectName = teacher.subjects?.[0]?.name || "課程";

  return (
    <div className="h-screen flex flex-col bg-gray-50">
      {/* 頂部標題 */}
      <div className="bg-white border-b px-6 py-4">
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <BookOpen className="h-6 w-6 text-blue-600" />
          {subjectName}({teacher.name}) - 學習專區
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          基於講義內容的智能學習助手
        </p>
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

          {/* 常見問題列表（按教材分組） */}
          <ScrollArea className="flex-1 h-0 px-4">
            {faqsLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
              </div>
            ) : faqData && faqData.materials.length > 0 ? (
              <div className="space-y-3 pb-4">
                {faqData.materials.map((item) => (
                  <div key={item.material.id} className="border rounded-lg bg-white">
                    {/* 教材標題（可點擊展開/收合） */}
                    <div
                      className="p-3 flex items-center justify-between cursor-pointer hover:bg-gray-50"
                      onClick={() => toggleExpand(item.material.id)}
                    >
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <BookOpen className="h-4 w-4 text-blue-600 flex-shrink-0" />
                        <span className="text-sm font-medium truncate">{item.material.title}</span>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="text-xs">
                          {item.count > 0 ? (
                            <span className="text-green-600 font-semibold">✅ {item.count}則</span>
                          ) : (
                            <span className="text-orange-600">⚠️ 未生成</span>
                          )}
                        </span>
                        <ChevronRight
                          className={`h-4 w-4 transition-transform ${
                            expandedMaterialIds.includes(item.material.id) ? 'rotate-90' : ''
                          }`}
                        />
                      </div>
                    </div>

                    {/* 問題列表（展開時顯示） */}
                    {expandedMaterialIds.includes(item.material.id) && item.faqs.length > 0 && (
                      <div className="border-t px-3 py-2 space-y-2">
                        {item.faqs.map((faq, index) => (
                          <div
                            key={faq.id}
                            className="p-2 bg-gray-50 rounded hover:bg-blue-50 cursor-pointer transition-colors"
                            onClick={() => {
                              setChatHistory((prev) => [
                                ...prev,
                                { role: "user", content: faq.question },
                                { role: "assistant", content: faq.answer }
                              ]);
                            }}
                          >
                            <div className="flex items-start gap-2">
                              <span className="text-xs font-semibold text-blue-600 mt-0.5">Q{index + 1}</span>
                              <p className="text-xs flex-1">{faq.question}</p>
                            </div>
                          </div>
                        ))}
                      </div>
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
                <p className="text-xs text-muted-foreground mt-1">
                  請到講義管理頁面點擊 ✨ 按鈕生成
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
                <MessageCircle className="h-12 w-12 text-gray-300 mb-3" />
                <p className="text-sm text-muted-foreground mb-4 max-w-md">
                  歡迎使用教材學習專區！可先參考左邊的常見問題，或直接輸入您的問題。
                </p>

                {/* 熱門問題輪播 */}
                {faqData && faqData.topFAQs && faqData.topFAQs.length > 0 && (
                  <div className="w-full max-w-2xl space-y-3">
                    <h3 className="text-xs font-semibold text-left text-gray-600">🔥 熱門問題</h3>
                    <div className="relative bg-gradient-to-r from-blue-50 to-indigo-50 rounded-lg p-4 border border-blue-200">
                      {/* 左箭頭 */}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="absolute left-1 top-1/2 -translate-y-1/2 h-7 w-7 rounded-full bg-white/80 hover:bg-white shadow-sm z-10"
                        onClick={() => {
                          setCurrentHotQuestionIndex((prev) => 
                            prev === 0 ? faqData.topFAQs.length - 1 : prev - 1
                          );
                        }}
                        disabled={faqData.topFAQs.length <= 1}
                      >
                        <ChevronLeft className="h-3 w-3" />
                      </Button>

                      {/* 問題內容 */}
                      <div className="px-8">
                        <Button
                          variant="ghost"
                          className="w-full justify-start text-left h-auto py-2 px-4 bg-white hover:bg-blue-50 rounded-lg shadow-sm border border-gray-200"
                          onClick={() => {
                            const currentFaq = faqData.topFAQs[currentHotQuestionIndex];
                            setChatHistory([
                              { role: "user", content: currentFaq.question },
                              { role: "assistant", content: currentFaq.answer }
                            ]);
                          }}
                        >
                          <div className="flex flex-col items-start gap-1 w-full">
                            <span className="text-xs font-semibold text-blue-600">Q{currentHotQuestionIndex + 1}</span>
                            <span className="text-xs font-medium text-gray-900 line-clamp-2">
                              {faqData.topFAQs[currentHotQuestionIndex].question}
                            </span>
                          </div>
                        </Button>
                      </div>

                      {/* 右箭頭 */}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7 rounded-full bg-white/80 hover:bg-white shadow-sm z-10"
                        onClick={() => {
                          setCurrentHotQuestionIndex((prev) => 
                            prev === faqData.topFAQs.length - 1 ? 0 : prev + 1
                          );
                        }}
                        disabled={faqData.topFAQs.length <= 1}
                      >
                        <ChevronRight className="h-3 w-3" />
                      </Button>

                      {/* 頁碼指示器 */}
                      <div className="flex justify-center gap-1 mt-2">
                        {faqData.topFAQs.map((_, index) => (
                          <button
                            key={index}
                            className={`h-1.5 rounded-full transition-all ${
                              index === currentHotQuestionIndex 
                                ? 'w-4 bg-blue-600' 
                                : 'w-1.5 bg-gray-300 hover:bg-gray-400'
                            }`}
                            onClick={() => setCurrentHotQuestionIndex(index)}
                          />
                        ))}
                      </div>
                    </div>

                    {/* 快捷按鈕 */}
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="justify-start text-xs h-8"
                        onClick={() => setMessage("📝 來個小測驗：請根據講義內容出 3 道選擇題")}
                      >
                        📝 來個小測驗
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="justify-start text-xs h-8"
                        onClick={() => setMessage("💡 舉個實例：請用實際案例說明這個概念")}
                      >
                        💡 舉個實例
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="justify-start text-xs h-8"
                        onClick={() => setMessage("🔍 深入解釋：請詳細解釋這個概念的內涵")}
                      >
                        🔍 深入解釋
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="justify-start text-xs h-8"
                        onClick={() => setMessage("📊 相關概念：還有哪些相關的重要概念？")}
                      >
                        📊 相關概念
                      </Button>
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
                      className={`max-w-[80%] rounded-lg px-4 py-3 ${
                        msg.role === "user"
                          ? "bg-blue-600 text-white"
                          : "bg-gray-100 text-gray-900"
                      }`}
                    >
                      <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                      {msg.sources && msg.sources.length > 0 && (
                        <div className="mt-3 pt-3 border-t border-gray-200">
                          <p className="text-xs font-semibold mb-2">參考來源：</p>
                          {msg.sources.map((source, idx) => (
                            <div key={idx} className="text-xs mb-1">
                              <span className="font-medium">{source.materialTitle}</span>
                              {source.chapterTitle && (
                                <span className="text-gray-600"> - {source.chapterTitle}</span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </ScrollArea>

          {/* 輸入區 */}
          <div className="border-t p-4 bg-gray-50">
            <div className="flex gap-2">
              <Input
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                onKeyPress={(e) => e.key === "Enter" && handleSendMessage()}
                placeholder="輸入您的問題..."
                disabled={chatMutation.isPending}
                className="flex-1"
              />
              <Button
                onClick={handleSendMessage}
                disabled={!message.trim() || chatMutation.isPending}
              >
                {chatMutation.isPending ? (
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
