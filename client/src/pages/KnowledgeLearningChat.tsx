import { useState, useEffect, useRef } from "react";
import { useRoute, Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { 
  ArrowLeft, 
  Send, 
  Trash2, 
  BookOpen,
  Loader2,
  FileText,
} from "lucide-react";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { cleanMarkdown } from "@/lib/markdownCleaner";

// 移除 HTML 標籤的函數
function stripHtmlTags(html: string): string {
  // 使用正則表達式移除所有 HTML 標籤
  return html.replace(/<[^>]*>/g, '');
}

export function KnowledgeLearningChat() {
  const [, params] = useRoute("/student/knowledge-learning/:category");
  const category = params?.category || "";
  
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState<Array<{
    role: "user" | "assistant";
    content: string;
    sources?: Array<{
      documentTitle: string;
      chunkIndex: number;
      chunkText: string;
      similarity: number;
    }>;
  }>>([]);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // 獲取或創建會話
  const { data: sessionData, isLoading: isLoadingSession } = 
    trpc.knowledgeLearning.getOrCreateSession.useQuery(
      { category },
      { enabled: !!category }
    );

  // AI 對話 mutation
  const chatMutation = trpc.knowledgeLearning.chat.useMutation({
    onSuccess: (data) => {
      // 添加 AI 回答到訊息列表
      setMessages(prev => [...prev, {
        role: "assistant",
        content: data.message,
        sources: data.sources,
      }]);
    },
  });

  // 清除會話 mutation
  const clearMutation = trpc.knowledgeLearning.clearSession.useMutation({
    onSuccess: () => {
      setMessages([]);
    },
  });

  // 載入會話歷史
  useEffect(() => {
    if (sessionData?.session && sessionData?.messages) {
      setSessionId(sessionData.session.id);
      
      // 將歷史訊息轉換為前端格式
      const formattedMessages = sessionData.messages.map((msg: any) => ({
        role: msg.role,
        content: msg.content,
        sources: msg.sources ? JSON.parse(msg.sources) : undefined,
      }));
      
      setMessages(formattedMessages);
    }
  }, [sessionData]);

  // 自動滾動到底部
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  // 發送訊息
  const handleSend = () => {
    if (!message.trim() || !sessionId) return;

    // 添加用戶訊息到列表
    setMessages(prev => [...prev, {
      role: "user",
      content: message,
    }]);

    // 調用 AI 對話 API
    chatMutation.mutate({
      sessionId,
      category,
      message,
    });

    setMessage("");
  };

  // 清除對話
  const handleClear = () => {
    if (!sessionId) return;
    if (!confirm("確定要清除所有對話記錄嗎？")) return;
    
    clearMutation.mutate({ sessionId });
  };

  // 獲取分類資訊
  const { data: categoriesData } = trpc.knowledgeLearning.listCategories.useQuery();
  const categoryData = categoriesData?.categories.find(c => c.id === category);

  if (isLoadingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* 頁面標題 */}
      <div className="border-b bg-card">
        <div className="container py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <Link href="/student/knowledge-learning">
                <Button variant="ghost" size="sm">
                  <ArrowLeft className="w-4 h-4 mr-2" />
                  返回類科列表
                </Button>
              </Link>
              <div className="flex items-center gap-3">
                <div
                  className="w-3 h-3 rounded-full"
                  style={{ backgroundColor: categoryData?.color || "#3b82f6" }}
                />
                <div>
                  <h1 className="text-xl font-bold">
                    {categoryData?.displayName || categoryData?.name || "知識庫學習"}
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    AI 引導式學習 · {messages.length} 則對話
                  </p>
                </div>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleClear}
              disabled={messages.length === 0 || clearMutation.isPending}
            >
              <Trash2 className="w-4 h-4 mr-2" />
              清除對話
            </Button>
          </div>
        </div>
      </div>

      {/* 對話區域 */}
      <div className="flex-1 container py-6 flex flex-col">
        <Card className="flex-1 flex flex-col">
          <CardContent className="flex-1 flex flex-col p-0">
            {/* 訊息列表 */}
            <ScrollArea className="flex-1 p-6" ref={scrollRef}>
              {messages.length === 0 ? (
                <div className="text-center py-12">
                  <BookOpen className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
                  <h3 className="text-lg font-medium mb-2">開始學習吧！</h3>
                  <p className="text-muted-foreground">
                    我會根據知識庫內容回答您的問題，並標註來源
                  </p>
                </div>
              ) : (
                <div className="space-y-6">
                  {messages.map((msg, index) => (
                    <div
                      key={index}
                      className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[80%] ${
                          msg.role === "user"
                            ? "bg-primary text-primary-foreground rounded-lg p-4"
                            : "space-y-3"
                        }`}
                      >
                        {msg.role === "user" ? (
                          <p className="whitespace-pre-wrap">{msg.content}</p>
                        ) : (
                          <>
                            <div className="bg-muted rounded-lg p-4">
                              <MarkdownRenderer>{cleanMarkdown(cleanMarkdown(msg.content))}</MarkdownRenderer>
                            </div>
                            
                            {/* 來源標註 */}
                            {msg.sources && msg.sources.length > 0 && (
                              <div className="space-y-2">
                                <p className="text-sm font-medium text-muted-foreground">
                                  📚 參考來源（共 {msg.sources.length} 個知識片段）：
                                </p>
                                {msg.sources.map((source, sourceIndex) => (
                                  <Card key={sourceIndex} className="bg-card/50">
                                    <CardHeader className="p-3">
                                      <div className="flex items-start gap-2">
                                        <FileText className="w-4 h-4 mt-0.5 text-primary" />
                                        <div className="flex-1 min-w-0">
                                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                                            <Badge variant="outline" className="text-xs">
                                              來源 {sourceIndex + 1}
                                            </Badge>
                                            <Badge variant="secondary" className="text-xs">
                                              相似度: {(source.similarity * 100).toFixed(0)}%
                                            </Badge>
                                            <Badge variant="secondary" className="text-xs">
                                              片段 #{source.chunkIndex}
                                            </Badge>
                                          </div>
                                          <span className="text-sm font-medium truncate block mb-1">
                                            {source.documentTitle}
                                          </span>
                          <p className="text-xs text-muted-foreground line-clamp-3">
                            {stripHtmlTags(source.chunkText)}
                          </p>
                                        </div>
                                      </div>
                                    </CardHeader>
                                  </Card>
                                ))}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                  
                  {/* 載入中指示器 */}
                  {chatMutation.isPending && (
                    <div className="flex justify-start">
                      <div className="bg-muted rounded-lg p-4">
                        <Loader2 className="w-5 h-5 animate-spin text-primary" />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </ScrollArea>

            {/* 輸入區域 */}
            <div className="border-t p-4">
              <div className="flex gap-2">
                <Input
                  placeholder="輸入您的問題..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                  disabled={chatMutation.isPending}
                />
                <Button
                  onClick={handleSend}
                  disabled={!message.trim() || chatMutation.isPending}
                >
                  <Send className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
