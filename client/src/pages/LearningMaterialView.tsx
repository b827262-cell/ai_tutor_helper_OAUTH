/**
 * PDF 學習頁面（分割畫面）
 * 左側：PDF 閱讀器（支援翻頁）
 * 右側：AI 學習助教對話框（支援貼上圖片、快捷按鈕）
 */

import { useState, useRef, useEffect, useMemo } from "react";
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
  Image as ImageIcon,
  Save,
  PanelLeftClose,
  PanelRightClose,
  Columns2,
  Settings,
  Trash2,
  Loader2,
} from "lucide-react";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { cleanMarkdown } from "@/lib/markdownCleaner";
import PdfViewerWithCrop from "@/components/PdfViewerWithCrop";
import { ImageEditModal } from "@/components/ImageEditModal";
import QuestionPanel, { ExtractedQuestion } from "@/components/QuestionPanel";
import * as pdfjs from "pdfjs-dist";

// 設置 PDF.js worker
pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

interface Message {
  role: "user" | "assistant";
  content: string;
  image?: string; // Base64 圖片（相容舊格式）
  images?: string[]; // 多張 Base64 圖片
  isDetailRequest?: boolean; // 標記此訊息是詳解請求，對應的回應不顯示詳解按鈕
}

export default function LearningMaterialView() {
  const [, params] = useRoute("/learning/:id");
  const materialId = params?.id ? parseInt(params.id) : 0;

  const [numPages, setNumPages] = useState<number>(0);
  const [pageNumber, setPageNumber] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.3);
  const [viewMode, setViewMode] = useState<'split' | 'pdf-only' | 'chat-only'>('split'); // 顯示模式
  
  // AI 回應設定
  const [responseMode, setResponseMode] = useState<'streaming' | 'complete'>(() => {
    return (localStorage.getItem('aiResponseMode') as 'streaming' | 'complete') || 'streaming';
  });
  const [streamingSpeed, setStreamingSpeed] = useState<'slow' | 'normal' | 'fast'>(() => {
    return (localStorage.getItem('aiStreamingSpeed') as 'slow' | 'normal' | 'fast') || 'normal';
  });
  const [showSettings, setShowSettings] = useState(false);
  
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [pastedImages, setPastedImages] = useState<string[]>([]); // 支援多張圖片
  const [cropDialogOpen, setCropDialogOpen] = useState(false);
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 處理檔案上傳圖片
  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    if (pastedImages.length >= 3) {
      toast.error('最多只能加入 3 張圖片');
      e.target.value = '';
      return;
    }
    // 只處理第一張，讓使用者先裁切後再繼續加入
    const file = files[0];
    if (!file.type.startsWith('image/')) {
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    setPendingCropFile(file);
    setCropDialogOpen(true);
    // 清空 input 值，方便重複選取同一張圖片
    e.target.value = '';
  }

  // 獲取學習資料詳情
  const { data: materialData } = trpc.learningMaterials.getById.useQuery({ id: materialId });

  // 獲取 PDF 代理數據（解決 CORS 問題）
  const { data: pdfProxyData } = trpc.learningMaterials.getPdfProxy.useQuery(
    { materialId },
    { enabled: !!materialId }
  );

  // 將 Base64 轉換為 Data URL（使用 useMemo 優化性能）
  const pdfDataUrl = useMemo(() => {
    if (!pdfProxyData?.base64) return null;
    return `data:${pdfProxyData.mimeType};base64,${pdfProxyData.base64}`;
  }, [pdfProxyData?.base64, pdfProxyData?.mimeType]);

  // 獲取對話記錄
  const { data: conversationData } = trpc.learningMaterials.getConversation.useQuery({
    materialId,
  });

  // 保存對話記錄 mutation
  const saveConversationMutation = trpc.learningMaterials.saveConversation.useMutation({
    onSuccess: (data, variables, context) => {
      // 自動保存時不顯示提示，手動保存時顯示
      if ((context as any)?.showToast !== false) {
        toast.success("對話記錄已保存");
      }
    },
    onError: (error) => {
      toast.error(`保存失敗：${error.message}`);
    },
  });

  // 閱讀進度
  const { data: readingProgressData } = trpc.learningMaterials.getReadingProgress.useQuery(
    { materialId },
    { enabled: !!materialId }
  );
  const saveReadingProgressMutation = trpc.learningMaterials.saveReadingProgress.useMutation();

  // 載入上次閱讀頁數
  useEffect(() => {
    if (readingProgressData?.lastPage && readingProgressData.lastPage > 1) {
      setPageNumber(readingProgressData.lastPage);
    }
  }, [readingProgressData?.lastPage]);

  // AI 對話 mutation
  const chatMutation = trpc.learningMaterials.chat.useMutation();

  // 扣點版 AI 對話 mutation（詳細說明 / 延伸學習 / 知識點建立）
  const chatWithPointsMutation = trpc.learningMaterials.chatWithPoints.useMutation({
    onError: (error) => {
      if (error.message.includes("點數不足")) {
        toast.error("點數不足，無法使用此功能（需要至少 1 點）");
      } else {
        toast.error(error.message || "發送失敗，請再試一次");
      }
    },
  });

  // 載入對話記錄
  useEffect(() => {
    if (conversationData?.conversation) {
      const savedMessages = conversationData.conversation.conversationData as Message[];
      if (savedMessages && Array.isArray(savedMessages)) {
        setMessages(savedMessages);
      }
    }
  }, [conversationData]);

  // 自動滾動到最新訊息（改用容器滾動，避免觸發 window scroll 導致 dvh 重算跑版）
  useEffect(() => {
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
    }
  }, [messages]);

  // 處理翻頁（翻頁後自動儲存進度）
  function goToPrevPage() {
    setPageNumber((prev) => {
      const next = Math.max(prev - 1, 1);
      if (next !== prev && materialId) {
        saveReadingProgressMutation.mutate({ materialId, lastPage: next });
      }
      return next;
    });
  }

  function goToNextPage() {
    setPageNumber((prev) => {
      const next = Math.min(prev + 1, numPages);
      if (next !== prev && materialId) {
        saveReadingProgressMutation.mutate({ materialId, lastPage: next });
      }
      return next;
    });
  }

  // 處理縮放
  function zoomIn() {
    setScale((prev) => Math.min(prev + 0.1, 3.0));
  }

  function zoomOut() {
    setScale((prev) => Math.max(prev - 0.1, 0.5));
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
      // +/= 鍵放大
      else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        zoomIn();
      }
      // - 鍵縮小
      else if (e.key === "-") {
        e.preventDefault();
        zoomOut();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [pageNumber, numPages, scale]);

  // 處理貼上圖片
  useEffect(() => {
    function handlePaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            const reader = new FileReader();
            reader.onload = (event) => {
              const dataUrl = event.target?.result as string;
              if (pastedImages.length >= 3) {
                toast.error("最多只能貼上 3 張圖片");
                return;
              }
              // 貼上後先開啟裁切對話框
              // 將 dataUrl 轉成 File 物件
              fetch(dataUrl).then(r => r.blob()).then(blob => {
                const f = new File([blob], 'paste.png', { type: blob.type || 'image/png' });
                setPendingCropFile(f);
                setCropDialogOpen(true);
              });
            };
            reader.readAsDataURL(file);
          }
        }
      }
    }

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, []);

  // 發送訊息（扣點版，用於快捷按鈕）
  async function sendMessageWithPoints(
    messageText: string,
    buttonType: "detailed" | "extended" | "knowledge"
  ) {
    if (!messageText.trim() && pastedImages.length === 0) return;

    const userMessage: Message = {
      role: "user",
      content: messageText.trim(),
      images: pastedImages.length > 0 ? [...pastedImages] : undefined,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setPastedImages([]);
    setIsStreaming(true);

    try {
      const response = await chatWithPointsMutation.mutateAsync({
        materialId,
        message: userMessage.content,
        images: userMessage.images,
        conversationHistory: messages,
        buttonType,
      });

      toast.success("已扣除 1 點");

      if (responseMode === 'streaming') {
        let currentContent = "";
        const assistantMessage: Message = { role: "assistant", content: "" };
        setMessages((prev) => [...prev, assistantMessage]);
        const speed = streamingSpeed === 'slow' ? 50 : streamingSpeed === 'fast' ? 10 : 30;
        for (const char of response.response) {
          currentContent += char;
          setMessages((prev) => {
            const newMessages = [...prev];
            newMessages[newMessages.length - 1] = { ...assistantMessage, content: currentContent };
            return newMessages;
          });
          await new Promise((resolve) => setTimeout(resolve, speed));
        }
      } else {
        setMessages((prev) => [...prev, { role: "assistant", content: response.response }]);
      }

      setTimeout(() => {
        saveConversationMutation.mutate({
          materialId,
          pageNumber,
          conversationData: [...messages, userMessage, { role: "assistant", content: response.response }],
        }, { context: { showToast: false } });
      }, 500);
    } catch (error: any) {
      // 錯誤已由 onError 處理
    } finally {
      setIsStreaming(false);
      setTimeout(() => { textareaRef.current?.focus(); }, 100);
    }
  }

  // 發送訊息
  async function sendMessage(overrideText?: string, isDetailRequest?: boolean) {
    const text = overrideText ?? input.trim();
    if (!text && pastedImages.length === 0) {
      toast.error("請輸入問題或貼上圖片");
      return;
    }

    const userMessage: Message = {
      role: "user",
      content: text,
      images: pastedImages.length > 0 ? [...pastedImages] : undefined,
      isDetailRequest: isDetailRequest || false,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setPastedImages([]);
    setIsStreaming(true);

    try {
      const response = await chatMutation.mutateAsync({
        materialId,
        message: userMessage.content,
        images: userMessage.images,
        conversationHistory: messages,
      });

      if (responseMode === 'streaming') {
        // 流式輸出
        let currentContent = "";
        const assistantMessage: Message = {
          role: "assistant",
          content: "",
        };
        setMessages((prev) => [...prev, assistantMessage]);

        const speed = streamingSpeed === 'slow' ? 50 : streamingSpeed === 'fast' ? 10 : 30;
        
        for (const char of response.response) {
          currentContent += char;
          setMessages((prev) => {
            const newMessages = [...prev];
            newMessages[newMessages.length - 1] = {
              ...assistantMessage,
              content: currentContent,
            };
            return newMessages;
          });
          await new Promise((resolve) => setTimeout(resolve, speed));
        }
      } else {
        // 完整輸出
        const assistantMessage: Message = {
          role: "assistant",
          content: response.response,
        };
        setMessages((prev) => [...prev, assistantMessage]);
      }
      
      // 自動保存對話記錄
      setTimeout(() => {
        saveConversationMutation.mutate({
          materialId,
          pageNumber,
          conversationData: [...messages, userMessage, { role: "assistant", content: response.response }],
        });
      }, 500);
    } catch (error: any) {
      toast.error(error.message || "發送失敗，請再試一次");
    } finally {
      setIsStreaming(false);
      // 自動聚焦輸入框
      setTimeout(() => {
        textareaRef.current?.focus();
      }, 100);
    }
  }

  // 保存對話記錄
  function saveConversation() {
    saveConversationMutation.mutate({
      materialId,
      pageNumber,
      conversationData: messages,
    });
  }

  if (!materialData) {
    return (
      <div className="flex items-center justify-center h-screen">
        <p className="text-muted-foreground">載入中...</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col bg-background" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' }}>
      {/* 頂部導航列 */}
      <div className="border-b bg-card px-4 py-3 flex items-center justify-between sticky top-0 z-10 shrink-0">
        <div className="flex items-center gap-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => window.history.back()}
          >
            <ChevronLeft className="w-4 h-4 mr-1" />
            返回
          </Button>
          <h1 className="text-lg font-semibold">{materialData.material.title}</h1>
        </div>

        <div className="flex items-center gap-2">
          {/* 顯示模式切換 */}
          <Button
            variant={viewMode === 'split' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setViewMode('split')}
            title="分割畫面"
          >
            <Columns2 className="w-4 h-4" />
          </Button>
          <Button
            variant={viewMode === 'pdf-only' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setViewMode('pdf-only')}
            title="只顯示 PDF"
          >
            <PanelRightClose className="w-4 h-4" />
          </Button>
          <Button
            variant={viewMode === 'chat-only' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setViewMode('chat-only')}
            title="只顯示對話"
          >
            <PanelLeftClose className="w-4 h-4" />
          </Button>
          
          {/* 分隔線 */}
          <div className="h-6 w-px bg-border" />
          
          {/* 清除對話 */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (confirm('確定要清除所有對話記錄嗎？')) {
                setMessages([]);
                toast.success('對話記錄已清除');
              }
            }}
            title="清除對話"
            disabled={messages.length === 0}
          >
            <Trash2 className="w-4 h-4" />
          </Button>
          
          {/* 保存對話 */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              saveConversationMutation.mutate({
                materialId,
                conversationData: messages,
              });
            }}
            title="保存對話記錄"
            disabled={messages.length === 0 || saveConversationMutation.isPending}
          >
            <Save className="w-4 h-4" />
          </Button>
          
          {/* 分隔線 */}
          <div className="h-6 w-px bg-border" />

          {/* AI 回應設定 */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowSettings(!showSettings)}
          >
            <Settings className="w-4 h-4 mr-1" />
            設定
          </Button>

          {/* 保存對話 */}
          <Button
            variant="outline"
            size="sm"
            onClick={saveConversation}
            disabled={messages.length === 0}
          >
            <Save className="w-4 h-4 mr-1" />
            保存對話
          </Button>
        </div>
      </div>

      {/* AI 回應設定面板 */}
      {showSettings && (
        <div className="border-b bg-muted/30 px-4 py-3">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">回應模式：</span>
              <Button
                variant={responseMode === 'streaming' ? 'default' : 'outline'}
                size="sm"
                onClick={() => {
                  setResponseMode('streaming');
                  localStorage.setItem('aiResponseMode', 'streaming');
                }}
              >
                流式輸出
              </Button>
              <Button
                variant={responseMode === 'complete' ? 'default' : 'outline'}
                size="sm"
                onClick={() => {
                  setResponseMode('complete');
                  localStorage.setItem('aiResponseMode', 'complete');
                }}
              >
                完整輸出
              </Button>
            </div>

            {responseMode === 'streaming' && (
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium">輸出速度：</span>
                <Button
                  variant={streamingSpeed === 'slow' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => {
                    setStreamingSpeed('slow');
                    localStorage.setItem('aiStreamingSpeed', 'slow');
                  }}
                >
                  慢速
                </Button>
                <Button
                  variant={streamingSpeed === 'normal' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => {
                    setStreamingSpeed('normal');
                    localStorage.setItem('aiStreamingSpeed', 'normal');
                  }}
                >
                  正常
                </Button>
                <Button
                  variant={streamingSpeed === 'fast' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => {
                    setStreamingSpeed('fast');
                    localStorage.setItem('aiStreamingSpeed', 'fast');
                  }}
                >
                  快速
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 主要內容區域 */}
      <div className="flex-1 flex overflow-hidden" style={{ minHeight: 0 }}>
        {/* 左側：PDF 閱讀器 */}
        {viewMode !== 'chat-only' && (
          <div className={`flex flex-col border-r bg-muted/10 min-h-0 ${viewMode === 'split' ? 'w-1/2' : 'w-full'}`}>
            {/* PDF 工具列 */}
            <div className="border-b bg-card px-4 py-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium">
                  第 {pageNumber} 頁 / 共 {numPages} 頁
                </span>
              </div>
              
              <div className="flex items-center gap-2">
                <p className="text-xs text-muted-foreground">
                  💡 純文字題目：直接框選文字複製貼上 | 含圖形題目：Win + Shift + S 截圖後貼上
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-hidden">
              {pdfDataUrl ? (
                <PdfViewerWithCrop
                  url={pdfDataUrl}
                  height="100%"
                  showToolbar={false}
                  pageNumber={pageNumber}
                  onPageChange={setPageNumber}
                  onNumPagesChange={setNumPages}
                  scale={scale}
                  onScaleChange={setScale}
                />
              ) : (
                <div className="flex items-center justify-center h-full">
                  <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
                  <span className="ml-2 text-gray-600">載入 PDF 中...</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 右側：AI 對話框 */}
        {viewMode !== 'pdf-only' && (
          <div className={`flex flex-col bg-background min-h-0 ${viewMode === 'split' ? 'w-1/2' : 'w-full'}`}>
            {/* 對話標題 */}
            <div className="border-b bg-card px-4 py-3">
              <h2 className="font-semibold flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-primary" />
                AI 學習助教
              </h2>
              <p className="text-xs text-muted-foreground mt-1">
                📌 對話記錄會自動保存，但將於 2 個月後自動清除，請及時備份重要內容。
              </p>
            </div>

            {/* 題目清單（如果有提取的題目） */}
            {(materialData?.extractedQuestions || materialData?.material?.extractedQuestions) && Array.isArray(materialData.extractedQuestions || materialData?.material?.extractedQuestions) && ((materialData.extractedQuestions || materialData?.material?.extractedQuestions) as ExtractedQuestion[]).length > 0 && (
              <QuestionPanel
                questions={(materialData.extractedQuestions || materialData?.material?.extractedQuestions) as ExtractedQuestion[]}
                onAskAI={(prompt, imageBase64) => {
                  if (imageBase64) {
                    setPastedImages([imageBase64]);
                    setTimeout(() => sendMessage(prompt), 100);
                  } else {
                    sendMessage(prompt);
                  }
                }}
                isAILoading={isStreaming}
              />
            )}

            {/* 對話訊息區域 */}
            <div ref={messagesContainerRef} className="flex-1 overflow-y-auto p-4 space-y-4 min-h-0">
              {messages.length === 0 ? (
                <Card className="p-6 text-center">
                  <HelpCircle className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
                  <h3 className="font-semibold mb-2">開始學習</h3>
                  <p className="text-sm text-muted-foreground mb-4">
                    您可以：
                  </p>
                  <ul className="text-sm text-muted-foreground space-y-1">
                    <li>• 純文字題目：直接從 PDF 框選文字複製貼上</li>
                    <li>• 含圖形題目：使用 Win + Shift + S 截圖後貼上（Ctrl+V）</li>
                    <li>• 使用快捷按鈕快速提問</li>
                    <li>• 自行輸入問題</li>
                  </ul>
                </Card>
              ) : (
                messages.map((msg, index) => (
                  <div
                    key={index}
                    className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    <Card
                      className={`max-w-[80%] p-4 ${
                        msg.role === "user"
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted"
                      }`}
                    >
                      {/* 相容舊格式單張圖片 */}
                      {msg.image && !msg.images && (
                        <img src={msg.image} alt="用戶上傳" className="max-w-full rounded mb-2" />
                      )}
                      {/* 新格式多張圖片 */}
                      {msg.images && msg.images.length > 0 && (
                        <div className="flex flex-wrap gap-1 mb-2">
                          {msg.images.map((imgSrc, imgIdx) => (
                            <img key={imgIdx} src={imgSrc} alt={`用戶上傳 ${imgIdx + 1}`} className="max-h-40 max-w-[180px] rounded border object-contain" />
                          ))}
                        </div>
                      )}
                      {msg.role === "assistant" ? (
                        <>
                          {/* 如果內容包含「[詳細解說]」標記，將其轉為按鈕（不包含詳解請求的回應） */}
                          {msg.content.includes('[詳細解說]') && !messages[index - 1]?.isDetailRequest ? (
                            <>
                              <MarkdownRenderer>
                                {cleanMarkdown(cleanMarkdown(
                                  msg.content.split('\n\n---\n📖 **[詳細解說]**')[0]
                                ))}
                              </MarkdownRenderer>
                              <button
                                className="mt-3 px-3 py-1.5 text-sm rounded-md bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-colors flex items-center gap-1.5"
                                onClick={() => {
                                  if (!isStreaming) {
                                    sendMessage('請提供詳細解說，包含原理、步驟、範例。', true);
                                  }
                                }}
                                disabled={isStreaming}
                              >
                                📖 詳細解說
                              </button>
                            </>
                          ) : (
                            <MarkdownRenderer>{cleanMarkdown(cleanMarkdown(msg.content))}</MarkdownRenderer>
                          )}
                        </>
                      ) : (
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      )}
                    </Card>
                  </div>
                ))
              )}
              
              {/* AI 思考中動畫 */}
              {isStreaming && (
                <div className="flex justify-start">
                  <Card className="max-w-[80%] p-4 bg-muted">
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span className="text-sm">AI 思考中...</span>
                    </div>
                  </Card>
                </div>
              )}
              
              <div ref={messagesEndRef} />
            </div>

            {/* 快捷按鈕 */}
            <div className="border-t bg-card px-4 py-2 flex flex-wrap gap-2 items-center">
              <Button
                variant="outline"
                size="sm"
                onClick={() => sendMessage("請提供詳細、深入的說明，包含原理、步驟、範例。")}
                disabled={isStreaming}
              >
                <HelpCircle className="w-4 h-4 mr-1" />
                詳細說明
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => sendMessage("請提供相關的延伸學習資料和參考資源。")}
                disabled={isStreaming}
              >
                <BookOpen className="w-4 h-4 mr-1" />
                延伸學習
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => sendMessage("請幫我建立這個知識點的學習筆記。")}
                disabled={isStreaming}
              >
                <Save className="w-4 h-4 mr-1" />
                知識點建立
              </Button>
            </div>

            {/* 輸入框 */}
            <div className="border-t bg-card p-4">
              {/* 隱藏的檔案選取器 */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={handleFileUpload}
              />

              {pastedImages.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-2">
                  {pastedImages.map((img, idx) => (
                    <div key={idx} className="relative inline-block">
                      <img
                        src={img}
                        alt={`貼上的圖片 ${idx + 1}`}
                        className="max-h-28 max-w-[140px] rounded border object-contain"
                      />
                      <Button
                        variant="destructive"
                        size="icon"
                        className="absolute -top-2 -right-2 h-5 w-5"
                        onClick={() => setPastedImages((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <span className="text-xs font-bold">×</span>
                      </Button>
                      <span className="absolute bottom-0 left-0 right-0 text-center text-xs bg-black/50 text-white rounded-b">{idx + 1}/{pastedImages.length}</span>
                    </div>
                  ))}
                  {pastedImages.length < 3 && (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex flex-col items-center justify-center h-28 w-20 border-2 border-dashed border-muted-foreground/30 rounded text-xs text-muted-foreground text-center p-1 hover:border-primary hover:text-primary transition-colors"
                    >
                      <ImageIcon className="w-5 h-5 mb-1" />
                      加入第 {pastedImages.length + 1} 張
                    </button>
                  )}
                </div>
              )}

              <div className="flex gap-2">
                <Textarea
                  ref={textareaRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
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
                <div className="flex flex-col gap-1">
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-10"
                    title="上傳圖片"
                    disabled={isStreaming || pastedImages.length >= 3}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <ImageIcon className="w-4 h-4" />
                  </Button>
                  <Button
                    onClick={() => sendMessage()}
                    disabled={isStreaming || (!input.trim() && pastedImages.length === 0)}
                    size="icon"
                    className="flex-1 w-10"
                  >
                    <Send className="w-4 h-4" />
                  </Button>
                </div>
              </div>

              <div className="flex justify-between items-center mt-2">
                <p className="text-xs text-muted-foreground">
                  💡 純文字題目：直接從 PDF 框選文字複製貼上 | 含圖形題目：截圖後貼上（Ctrl+V）或點擊 📷 上傳
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 圖片裁切對話框 */}
      <ImageEditModal
        file={pendingCropFile}
        open={cropDialogOpen}
        onClose={() => {
          setCropDialogOpen(false);
          setPendingCropFile(null);
        }}
        onConfirm={(editedFile) => {
          const reader = new FileReader();
          reader.onload = (ev) => {
            const base64 = ev.target?.result as string;
            if (base64) {
              setPastedImages((prev) => {
                if (prev.length >= 3) return prev;
                const next = [...prev, base64];
                toast.success(`圖片已加入（${next.length}/3）`);
                return next;
              });
            }
          };
          reader.readAsDataURL(editedFile);
          setCropDialogOpen(false);
          setPendingCropFile(null);
        }}
      />
    </div>
  );
}
