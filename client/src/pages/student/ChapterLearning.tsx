import { useState, useEffect, useRef } from "react";
import { useParams, useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { ArrowLeft, Send, CheckCircle, BookOpen, Loader2, FileQuestion, Image as ImageIcon, X } from "lucide-react";
import { toast } from "sonner";
import { Streamdown } from "streamdown";

export default function ChapterLearning() {
  const params = useParams();
  const [, setLocation] = useLocation();
  
  const categoryId = parseInt(params.categoryId || "0");
  const chapterIndex = parseInt(params.chapterIndex || "0");
  const chapterTitle = decodeURIComponent(params.chapterTitle || "");
  
  const [message, setMessage] = useState("");
  const [uploadedImages, setUploadedImages] = useState<string[]>([]);
  const [conversationHistory, setConversationHistory] = useState<Array<{
    role: "user" | "assistant";
    content: string;
    image?: string;
    timestamp: number;
    sources?: Array<{
      documentTitle: string;
      chunkText: string;
    }>;
  }>>([]);
  const [progressId, setProgressId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const messagesEndRef = useRef<HTMLDivElement>(null);
  
  // 開始學習章節
  const startChapterMutation = trpc.knowledgeLearning.startChapterLearning.useMutation({
    onSuccess: (data) => {
      setProgressId(data.progressId);
      setConversationHistory([{
        role: "assistant",
        content: data.openingMessage,
        timestamp: Date.now(),
      }]);
    },
    onError: (error) => {
      alert(`錯誤：${error.message}`);
    },
  });
  
  // 繼續對話
  const continueMutation = trpc.knowledgeLearning.continueDialogue.useMutation({
    onSuccess: (data) => {
      setConversationHistory(prev => [
        ...prev,
        {
          role: "assistant",
          content: data.message,
          timestamp: Date.now(),
          sources: data.sources.length > 0 ? data.sources : undefined,
        },
      ]);
      setIsLoading(false);
      setMessage("");
    },
    onError: (error) => {
      alert(`錯誤：${error.message}`);
      setIsLoading(false);
    },
  });
  
  // 更新章節狀態
  const updateStatusMutation = trpc.knowledgeLearning.updateChapterStatus.useMutation({
    onSuccess: () => {
      alert("章節已標記為完成！");
      setLocation(`/student/knowledge-learning/guided/${categoryId}`);
    },
    onError: (error) => {
      alert(`錯誤：${error.message}`);
    },
  });
  
  // 初始化：開始學習章節
  useEffect(() => {
    if (categoryId && chapterIndex >= 0 && chapterTitle) {
      startChapterMutation.mutate({
        categoryId,
        chapterIndex,
        chapterTitle,
      });
    }
  }, [categoryId, chapterIndex, chapterTitle]);
  
  // 自動滾動到最新訊息
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [conversationHistory]);
  
  // 處理圖片上傳
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    // 檢查圖片數量限制
    if (uploadedImages.length >= 2) {
      toast.error('最多只能上傳 2 張圖片');
      return;
    }
    
    if (!file.type.startsWith('image/')) {
      toast.error('請上傳圖片檔案');
      return;
    }
    
    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target?.result as string;
      setUploadedImages(prev => [...prev, base64]);
    };
    reader.readAsDataURL(file);
    
    // 清空 input 以便下次可以上傳相同檔案
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };
  
  // 處理貼上圖片
  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    
    // 檢查圖片數量限制
    if (uploadedImages.length >= 2) {
      toast.error('最多只能上傳 2 張圖片');
      return;
    }
    
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.indexOf('image') !== -1) {
        const blob = item.getAsFile();
        if (blob) {
          const reader = new FileReader();
          reader.onload = (event) => {
            const base64 = event.target?.result as string;
            setUploadedImages(prev => [...prev, base64]);
          };
          reader.readAsDataURL(blob);
        }
        break;
      }
    }
  };
  
  // 發送訊息
  const handleSendMessage = async () => {
    if ((!message.trim() && uploadedImages.length === 0) || !progressId || isLoading) return;
    
    // 如果有圖片，先扣點（每張 1 點）
    if (uploadedImages.length > 0) {
      try {
        const deductResult = await trpc.credits.deductCredits.mutateAsync({
          amount: uploadedImages.length,
          type: 'chapter_image_upload',
          description: `智能課堂上傳 ${uploadedImages.length} 張圖片`,
        });
        
        if (!deductResult.success) {
          toast.error('點數不足，無法上傳圖片');
          return;
        }
      } catch (error) {
        toast.error('扣點失敗，請稍後再試');
        return;
      }
    }
    
    // 添加用戶訊息到對話歷史（只使用第一張圖片）
    setConversationHistory(prev => [
      ...prev,
      {
        role: "user",
        content: message,
        image: uploadedImages[0] || undefined,
        timestamp: Date.now(),
      },
    ]);
    
    setIsLoading(true);
    
    // 調用 API（只傳送第一張圖片）
    continueMutation.mutate({
      progressId,
      categoryId,
      message,
      image: uploadedImages[0] || undefined,
    });
    
    // 清空輸入
    setMessage('');
    setUploadedImages([]);
  };
  
  // 完成章節
  const handleCompleteChapter = () => {
    if (!progressId) return;
    
    updateStatusMutation.mutate({
      progressId,
      status: "completed",
    });
  };
  
  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50">
      {/* 頂部導航 */}
      <div className="bg-white border-b sticky top-0 z-10">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setLocation(`/student/knowledge-learning/guided/${categoryId}`)}
              >
                <ArrowLeft className="h-4 w-4 mr-2" />
                返回學習大綱
              </Button>
              <div className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-blue-600" />
                <h1 className="text-lg font-semibold">{chapterTitle}</h1>
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                onClick={() => setLocation(`/student/knowledge-learning/quiz/${categoryId}/${chapterIndex}/${encodeURIComponent(chapterTitle)}`)}
                variant="outline"
              >
                <FileQuestion className="h-4 w-4 mr-2" />
                開始測驗
              </Button>
              <Button
                onClick={handleCompleteChapter}
                disabled={!progressId || updateStatusMutation.isPending}
                className="bg-green-600 hover:bg-green-700"
              >
                <CheckCircle className="h-4 w-4 mr-2" />
                完成章節
              </Button>
            </div>
          </div>
        </div>
      </div>
      
      {/* 對話區域 */}
      <div className="container mx-auto px-4 py-8 max-w-4xl">
        <Card className="p-6 bg-white shadow-lg">
          {/* Loading 狀態 */}
          {startChapterMutation.isPending && conversationHistory.length === 0 && (
            <div className="flex flex-col items-center justify-center py-12">
              <Loader2 className="h-12 w-12 animate-spin text-blue-600 mb-4" />
              <p className="text-gray-600">正在準備學習內容...</p>
            </div>
          )}
          
          {/* 對話歷史 */}
          <div className="space-y-6 mb-6 max-h-[600px] overflow-y-auto">
            {conversationHistory.map((msg, index) => (
              <div
                key={index}
                className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[80%] rounded-lg p-4 ${
                    msg.role === "user"
                      ? "bg-blue-600 text-white"
                      : "bg-gray-100 text-gray-900"
                  }`}
                >
                  {msg.image && (
                    <img src={msg.image} alt="Uploaded" className="max-w-full rounded mb-2" />
                  )}
                  {msg.role === "assistant" ? (
                    <div className="prose prose-sm max-w-none">
                      <Streamdown>{msg.content}</Streamdown>
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  )}
                  
                  {/* 來源標註 */}
                  {msg.sources && msg.sources.length > 0 && (
                    <div className="mt-4 pt-4 border-t border-gray-300">
                      <p className="text-xs font-semibold mb-2">📚 參考來源：</p>
                      {msg.sources.map((source, idx) => (
                        <div key={idx} className="text-xs mb-2 p-2 bg-white rounded">
                          <p className="font-medium">[來源 {idx + 1}] {source.documentTitle}</p>
                          <p className="text-gray-600 mt-1">{source.chunkText.substring(0, 150)}...</p>
                        </div>
                      ))}
                    </div>
                  )}
                  
                  <p className="text-xs mt-2 opacity-70">
                    {new Date(msg.timestamp).toLocaleTimeString()}
                  </p>
                </div>
              </div>
            ))}
            
            {/* 載入中 */}
            {isLoading && (
              <div className="flex justify-start">
                <div className="bg-gray-100 rounded-lg p-4">
                  <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
                </div>
              </div>
            )}
            
            <div ref={messagesEndRef} />
          </div>
          
          {/* 圖片預覽 */}
          {uploadedImages.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-2">
              {uploadedImages.map((img, index) => (
                <div key={index} className="relative inline-block">
                  <img src={img} alt={`Preview ${index + 1}`} className="max-w-[200px] rounded border" />
                  <Button
                    onClick={() => setUploadedImages(prev => prev.filter((_, i) => i !== index))}
                    variant="destructive"
                    size="sm"
                    className="absolute top-1 right-1"
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </div>
              ))}
            </div>
          )}
          
          {/* 輸入框 */}
          <div className="flex gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              className="hidden"
            />
            <Button
              onClick={() => fileInputRef.current?.click()}
              variant="outline"
              size="sm"
              className="self-end"
              disabled={isLoading || !progressId || uploadedImages.length >= 2}
              title={uploadedImages.length >= 2 ? "已達上限（2 張）" : `上傳圖片（扣 1 點，已上傳 ${uploadedImages.length}/2）`}
            >
              <ImageIcon className="h-4 w-4" />
            </Button>
            <Textarea
              value={message}
              onChange={(e) => {
                const value = e.target.value;
                if (value.length <= 1000) {
                  setMessage(value);
                }
              }}
              onPaste={handlePaste}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSendMessage();
                }
              }}
              placeholder="輸入你的回答或問題（可貼上圖片）..."
              className="flex-1 min-h-[80px]"
              disabled={isLoading || !progressId}
            />
            <Button
              onClick={handleSendMessage}
              disabled={(!message.trim() && uploadedImages.length === 0) || isLoading || !progressId}
              className="self-end"
            >
              <Send className="h-4 w-4" />
            </Button>
          </div>
          
          <div className="flex justify-between items-center mt-2">
            <p className="text-xs text-gray-500">
              💡 提示：按 Enter 發送，Shift + Enter 換行，可貼上或上傳圖片（每張 1 點，最多 2 張）
            </p>
            <span className={`text-xs ${
              message.length > 900 ? 'text-red-500' : 'text-gray-500'
            }`}>
              {message.length} / 1000 字
            </span>
          </div>
        </Card>
      </div>
    </div>
  );
}
