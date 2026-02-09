/**
 * PDF 學習頁面（分割畫面）
 * 左側：PDF 閱讀器（支援翻頁）
 * 右側：AI 學習助教對話框（支援貼上圖片、快捷按鈕）
 */

import { useState, useRef, useEffect } from "react";
import { useRoute } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronRight,
  Send,
  HelpCircle,
  BookOpen,
  Target,
  Image as ImageIcon,
  Save,
  ZoomIn,
  ZoomOut,
  Trash2,
} from "lucide-react";
import { Streamdown } from "streamdown";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

// 設置 PDF.js worker
pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

interface Message {
  role: "user" | "assistant";
  content: string;
  image?: string; // Base64 圖片
}

export default function LearningMaterialView() {
  const [, params] = useRoute("/learning/:id");
  const materialId = params?.id ? parseInt(params.id) : 0;

  const [numPages, setNumPages] = useState<number>(0);
  const [pageNumber, setPageNumber] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.3); // PDF 縮放比例（預設 130%）
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [pastedImage, setPastedImage] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // 獲取學習資料詳情
  const { data: materialData } = trpc.learningMaterials.getById.useQuery({ id: materialId });

  // 獲取對話記錄
  const { data: conversationData } = trpc.learningMaterials.getConversation.useQuery({
    materialId,
  });

  // 保存對話記錄 mutation
  const saveConversationMutation = trpc.learningMaterials.saveConversation.useMutation({
    onSuccess: () => {
      toast.success("對話記錄已保存");
    },
    onError: (error) => {
      toast.error(`保存失敗：${error.message}`);
    },
  });

  // 載入對話記錄
  useEffect(() => {
    if (conversationData?.conversation) {
      const savedMessages = conversationData.conversation.conversationData as Message[];
      if (savedMessages && Array.isArray(savedMessages)) {
        setMessages(savedMessages);
      }
      if (conversationData.conversation.pageNumber) {
        setPageNumber(conversationData.conversation.pageNumber);
      }
    }
  }, [conversationData]);

  // 自動保存對話記錄（頁面離開時）
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (messages.length > 0) {
        saveConversation();
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [messages]);

  // 自動滾動到底部
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // PDF 載入完成
  function onDocumentLoadSuccess({ numPages }: { numPages: number }) {
    setNumPages(numPages);
  }

  // 上一頁
  function goToPrevPage() {
    setPageNumber((prev) => Math.max(prev - 1, 1));
  }

  // 下一頁
  function goToNextPage() {
    setPageNumber((prev) => Math.min(prev + 1, numPages));
  }

  // 處理鍵盤事件（左右鍵翻頁、+/- 鍵縮放）
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      // 左右箭頭鍵翻頁
      if (e.key === "ArrowLeft") {
        goToPrevPage();
      } else if (e.key === "ArrowRight") {
        goToNextPage();
      }
      // + 鍵放大（支援 + 和 =）
      else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        setScale((prev) => Math.min(2.0, prev + 0.1));
      }
      // - 鍵縮小
      else if (e.key === "-") {
        e.preventDefault();
        setScale((prev) => Math.max(0.5, prev - 0.1));
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [numPages]);

  // 處理貼上圖片
  function handlePaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const items = e.clipboardData?.items;
    if (!items) return;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.indexOf("image") !== -1) {
        const file = item.getAsFile();
        if (file) {
          const reader = new FileReader();
          reader.onload = (event) => {
            const base64 = event.target?.result as string;
            setPastedImage(base64);
            toast.success("圖片已貼上，可以開始提問");
          };
          reader.readAsDataURL(file);
        }
        break;
      }
    }
  }

  // 發送訊息（使用流式回應）
  async function sendMessage(quickPrompt?: string) {
    const messageContent = quickPrompt || input.trim();
    if (!messageContent && !pastedImage) {
      toast.error("請輸入問題或貼上圖片");
      return;
    }

    const userMessage: Message = {
      role: "user",
      content: messageContent,
      image: pastedImage || undefined,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setPastedImage(null);
    setIsStreaming(true);

    // 使用 EventSource 接收流式回應
    try {
      const response = await fetch("/api/stream/learning-chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          materialId,
          message: messageContent,
          image: pastedImage || undefined,
          conversationHistory: messages.map((msg) => ({
            role: msg.role,
            content: msg.content,
          })),
        }),
      });

      if (!response.ok) {
        throw new Error("網路請求失敗");
      }

      // 讀取流式回應
      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let assistantContent = "";

      // 添加一個空的 assistant 訊息
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "" },
      ]);

      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");

        for (const line of lines) {
          if (line.startsWith("event: ")) {
            const event = line.substring(7).trim();
            if (event === "done") {
              setIsStreaming(false);
              break;
            } else if (event === "error") {
              setIsStreaming(false);
              toast.error("AI 對話失敗");
              break;
            }
          } else if (line.startsWith("data: ")) {
            const data = JSON.parse(line.substring(6));
            if (data.content) {
              assistantContent += data.content;
              // 更新最後一個訊息
              setMessages((prev) => {
                const newMessages = [...prev];
                newMessages[newMessages.length - 1].content = assistantContent;
                return newMessages;
              });
            }
          }
        }
      }

      setIsStreaming(false);
    } catch (error: any) {
      console.error("流式回應錯誤:", error);
      toast.error(`AI 對話失敗：${error.message}`);
      setIsStreaming(false);
    }
  }

  // 快捷按鈕
  const quickButtons = [
    { icon: HelpCircle, label: "不懂，請簡單說明", prompt: "我不太懂這部分內容，可以用更簡單的方式說明嗎？" },
    { icon: BookOpen, label: "延伸學習", prompt: "這個主題有哪些延伸學習的內容？可以推薦相關資源嗎？" },
    { icon: Target, label: "知識點建立", prompt: "請幫我整理這個主題的重點知識點，建立知識架構。" },
  ];

  // 保存對話記錄
  function saveConversation() {
    saveConversationMutation.mutate({
      materialId,
      pageNumber,
      conversationData: messages,
    });
  }

  if (!materialData?.material) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-center">
          <p className="text-muted-foreground">載入中...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen">
      {/* 左側：PDF 閱讀器 */}
      <div className="w-1/2 border-r flex flex-col bg-gray-50">
        <div className="p-4 border-b bg-white flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-lg">{materialData.material.title}</h2>
            <p className="text-sm text-muted-foreground">
              第 {pageNumber} 頁 / 共 {numPages} 頁
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              ⌨️ 快捷鍵：左右箭頭鍵翻頁 | Win + Shift + S 截圖  |  +放大 -縮小 pdf
            </p>
          </div>
          
          {/* 縮放控制（移到頂部） */}
          <div className="flex items-center gap-2">
            <Button
              onClick={() => setScale(Math.max(0.5, scale - 0.1))}
              disabled={scale <= 0.5}
              variant="outline"
              size="sm"
              title="縮小"
            >
              <ZoomOut className="w-4 h-4" />
            </Button>
            <span className="text-sm text-muted-foreground min-w-[60px] text-center">
              {Math.round(scale * 100)}%
            </span>
            <Button
              onClick={() => setScale(Math.min(2.0, scale + 0.1))}
              disabled={scale >= 2.0}
              variant="outline"
              size="sm"
              title="放大"
            >
              <ZoomIn className="w-4 h-4" />
            </Button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <Document
            file={materialData.material.fileUrl}
            onLoadSuccess={onDocumentLoadSuccess}
            loading={<div className="text-center">載入 PDF 中...</div>}
            error={<div className="text-center text-red-500">PDF 載入失敗</div>}
          >
            <Page 
              key={`${pageNumber}-${scale}`} 
              pageNumber={pageNumber} 
              scale={scale} 
              renderTextLayer={true}
              renderAnnotationLayer={true}
            />
          </Document>
        </div>

        <div className="p-4 border-t bg-white flex items-center justify-center gap-4">
          {/* 翻頁控制 */}
          <Button onClick={goToPrevPage} disabled={pageNumber <= 1} variant="outline">
            <ChevronLeft className="w-4 h-4 mr-2" />
            上一頁
          </Button>
          <span className="text-sm text-muted-foreground">
            {pageNumber} / {numPages}
          </span>
          <Button onClick={goToNextPage} disabled={pageNumber >= numPages} variant="outline">
            下一頁
            <ChevronRight className="w-4 h-4 ml-2" />
          </Button>
        </div>
      </div>

      {/* 右側：AI 對話框 */}
      <div className="w-1/2 flex flex-col">
        <div className="p-4 border-b bg-white flex items-center justify-between">
          <h2 className="font-semibold text-lg">AI 學習助教</h2>
          <div className="flex gap-2">
            <Button onClick={() => setMessages([])} variant="outline" size="sm" title="清除此次對話">
              <Trash2 className="w-4 h-4 mr-2" />
              清除對話
            </Button>
            <Button onClick={saveConversation} variant="outline" size="sm">
              <Save className="w-4 h-4 mr-2" />
              保存對話
            </Button>
          </div>
        </div>

        {/* 快捷按鈕 */}
        <div className="p-4 border-b bg-gray-50 flex gap-2 flex-wrap">
          {quickButtons.map((btn) => (
            <Button
              key={btn.label}
              onClick={() => sendMessage(btn.prompt)}
              variant="outline"
              size="sm"
              disabled={isStreaming}
            >
              <btn.icon className="w-4 h-4 mr-2" />
              {btn.label}
            </Button>
          ))}
        </div>

        {/* 對話記錄 */}
        <div className="flex-1 overflow-auto p-4 space-y-4">
          {messages.length === 0 ? (
            <div className="text-center text-muted-foreground py-12">
              <p className="mb-2">歡迎使用 AI 學習助教！</p>
              <p className="text-sm">您可以：</p>
              <ul className="text-sm mt-2 space-y-1">
                <li>• 截圖 PDF 內容並貼到輸入框</li>
                <li>• 使用快捷按鈕快速提問</li>
                <li>• 自行輸入問題</li>
              </ul>
            </div>
          ) : (
            messages.map((msg, idx) => (
              <div key={idx} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                <Card
                  className={`max-w-[80%] p-4 ${
                    msg.role === "user" ? "bg-primary text-primary-foreground" : "bg-white"
                  }`}
                >
                  {msg.image && (
                    <img src={msg.image} alt="Pasted" className="max-w-full rounded mb-2" />
                  )}
                  {msg.role === "assistant" ? (
                    <div className="prose prose-sm max-w-none">
                      <Streamdown>{msg.content}</Streamdown>
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  )}
                </Card>
              </div>
            ))
          )}
          {isStreaming && (
            <div className="flex justify-start">
              <Card className="max-w-[80%] p-4 bg-white">
                <p className="text-muted-foreground">AI 正在思考...</p>
              </Card>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* 輸入框 */}
        <div className="p-4 border-t bg-white">
          {pastedImage && (
            <div className="mb-2 relative inline-block">
              <img src={pastedImage} alt="Pasted" className="max-w-[200px] rounded border" />
              <Button
                onClick={() => setPastedImage(null)}
                variant="destructive"
                size="sm"
                className="absolute top-1 right-1"
              >
                ✕
              </Button>
            </div>
          )}
          <div className="flex gap-2">
            <Textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onPaste={handlePaste}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder="輸入問題或貼上截圖（Ctrl+V）..."
              className="flex-1 resize-none"
              rows={3}
              disabled={isStreaming}
            />
            <Button onClick={() => sendMessage()} disabled={isStreaming || (!input.trim() && !pastedImage)}>
              <Send className="w-4 h-4" />
            </Button>
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            提示：您可以直接貼上截圖（Ctrl+V），或使用快捷按鈕快速提問
          </p>
        </div>
      </div>
    </div>
  );
}
