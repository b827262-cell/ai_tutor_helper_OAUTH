import { useState, useRef, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Search, Send, BookOpen, Scale } from "lucide-react";
import { Streamdown } from "streamdown";

type Message = {
  role: "user" | "assistant";
  content: string;
};

export default function LawLearning() {
  const [selectedLaw, setSelectedLaw] = useState("全部法規"); // 搜尋區的法律選擇
  const [chatLaw, setChatLaw] = useState("全部法規"); // AI 對話區的法律選擇
  const [searchKeyword, setSearchKeyword] = useState("");
  const [userMessage, setUserMessage] = useState("");
  const [conversationHistory, setConversationHistory] = useState<Message[]>([]);
  const [currentAssistantMessage, setCurrentAssistantMessage] = useState("");
  const scrollAreaRef = useRef<HTMLDivElement>(null);

  // 獲取法律列表
  const { data: lawsData } = trpc.lawLearning.listLaws.useQuery();
  // 過濾掉「全部法規」（如果資料庫中有的話），因為我們會手動添加
  const laws = (lawsData?.laws || []).filter(law => law !== '全部法規');

  // 搜尋法條
  const searchMutation = trpc.lawLearning.searchArticles.useQuery(
    {
      lawName: selectedLaw,
      keyword: searchKeyword,
      limit: 10,
    },
    {
      enabled: searchKeyword.length > 0,
    }
  );

  // 引導式教學對話
  const chatMutation = trpc.lawLearning.chat.useMutation({
    onSuccess: (data) => {
      setConversationHistory((prev) => [
        ...prev,
        { role: "user", content: userMessage },
        { role: "assistant", content: data.message },
      ]);
      setCurrentAssistantMessage(data.message);
      setUserMessage("");
      // 自動滾動到最新訊息
      setTimeout(() => {
        if (scrollAreaRef.current) {
          const scrollContainer = scrollAreaRef.current.querySelector('[data-radix-scroll-area-viewport]');
          if (scrollContainer) {
            scrollContainer.scrollTop = scrollContainer.scrollHeight;
          }
        }
      }, 100);
    },
  });

  const handleSendMessage = () => {
    if (!userMessage.trim()) return;

    chatMutation.mutate({
      lawName: chatLaw, // 使用 AI 對話區的法律選擇
      userMessage,
      conversationHistory,
    });
  };

  return (
    <div className="container mx-auto py-8 px-4">
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <Scale className="h-8 w-8 text-primary" />
          <h1 className="text-3xl font-bold">六法全書 - 引導式學習</h1>
        </div>
        <p className="text-muted-foreground">
          透過 AI 引導式教學，深入理解法律條文的意義和應用
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 左側：法條搜尋 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BookOpen className="h-5 w-5" />
              法條搜尋
            </CardTitle>
            <CardDescription>
              輸入關鍵字搜尋相關法條
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {/* 法律選擇 */}
              <div>
                <label className="text-sm font-medium mb-2 block">選擇法律</label>
                <select
                  value={selectedLaw}
                  onChange={(e) => setSelectedLaw(e.target.value)}
                  className="w-full px-3 py-2 border rounded-md"
                >
                  <option value="全部法規">全部法規</option>
                  {laws.map((law) => (
                    <option key={law} value={law}>{law}</option>
                  ))}
                </select>
              </div>

              {/* 搜尋輸入 */}
              <div>
                <label className="text-sm font-medium mb-2 block">搜尋關鍵字</label>
                <div className="flex gap-2">
                  <Input
                    placeholder="例如：契約、所有權、繼承..."
                    value={searchKeyword}
                    onChange={(e) => setSearchKeyword(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        searchMutation.refetch();
                      }
                    }}
                  />
                  <Button
                    onClick={() => searchMutation.refetch()}
                    disabled={!searchKeyword.trim()}
                  >
                    <Search className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {/* 搜尋結果 */}
              <div>
                <label className="text-sm font-medium mb-2 block">搜尋結果</label>
                <ScrollArea className="h-[400px] border rounded-md p-4">
                  {searchMutation.isLoading && (
                    <p className="text-muted-foreground text-center py-8">
                      搜尋中...
                    </p>
                  )}
                  {searchMutation.data && searchMutation.data.articles.length === 0 && (
                    <p className="text-muted-foreground text-center py-8">
                      找不到相關法條
                    </p>
                  )}
                  {searchMutation.data && searchMutation.data.articles.length > 0 && (
                    <div className="space-y-4">
                      {searchMutation.data.articles.map((article) => (
                        <div
                          key={article.id}
                          className="p-3 border rounded-md hover:bg-accent cursor-pointer transition-colors"
                          onClick={() => {
                            // 不自動切換法律選擇器，保持「全部法規」讓 AI 可以跨法條查詢相關內容
                            // 直接將完整法條內容傳遞給 AI，並明確說明可以參考相關法條
                            const fullMessage = `請說明${article.lawName}${article.articleNo}的內容和應用。\n\n條文內容：\n${article.content}\n\n請完整解釋條文中的所有概念，如果需要可以參考相關法條進行說明。`;
                            setUserMessage(fullMessage);
                          }}
                        >
                          <div className="font-semibold text-primary mb-1">
                            {article.articleNo}
                          </div>
                          {article.chapter && (
                            <div className="text-xs text-muted-foreground mb-2">
                              {article.book} {article.chapter}
                            </div>
                          )}
                          <div className="text-sm">{article.content}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </ScrollArea>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 右側：引導式教學對話 */}
        <Card>
          <CardHeader>
            <CardTitle>AI 引導式教學</CardTitle>
            <CardDescription>
              提出問題，AI 會引導您理解法律條文
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {/* AI 對話區的法律選擇器 */}
              <div>
                <label className="text-sm font-medium mb-2 block">對話範圍（選擇 AI 回答時參考的法律）</label>
                <select
                  value={chatLaw}
                  onChange={(e) => setChatLaw(e.target.value)}
                  className="w-full px-3 py-2 border rounded-md"
                >
                  <option value="全部法規">全部法規</option>
                  {laws.map((law) => (
                    <option key={law} value={law}>{law}</option>
                  ))}
                </select>
              </div>
              {/* 對話歷史 */}
              <ScrollArea ref={scrollAreaRef} className="h-[400px] border rounded-md p-4">
                {conversationHistory.length === 0 && (
                  <div className="text-center py-8 text-muted-foreground">
                    <p className="mb-4">👋 歡迎來到六法全書引導式學習！</p>
                    <p className="text-sm">
                      您可以：
                      <br />
                      • 搜尋法條並點擊查看
                      <br />
                      • 直接提問法律問題
                      <br />
                      • 請 AI 解釋特定法條
                      <br />• 討論實際案例的法律適用
                    </p>
                  </div>
                )}
                {conversationHistory.map((msg, index) => (
                  <div
                    key={index}
                    className={`mb-4 ${
                      msg.role === "user" ? "text-right" : "text-left"
                    }`}
                  >
                    <div
                      className={`inline-block max-w-[80%] p-3 rounded-lg ${
                        msg.role === "user"
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted"
                      }`}
                    >
                      {msg.role === "assistant" ? (
                        <Streamdown>{msg.content}</Streamdown>
                      ) : (
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      )}
                    </div>
                  </div>
                ))}
                {chatMutation.isPending && (
                  <div className="text-left mb-4">
                    <div className="inline-block max-w-[80%] p-3 rounded-lg bg-muted">
                      <div className="flex items-center gap-2">
                        <div className="flex gap-1">
                          <div className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
                          <div className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
                          <div className="w-2 h-2 bg-primary rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
                        </div>
                        <p className="text-muted-foreground">AI 正在思考...</p>
                      </div>
                    </div>
                  </div>
                )}
              </ScrollArea>

              {/* 輸入區域 */}
              <div className="space-y-2">
                <Textarea
                  placeholder="輸入您的問題或想討論的法律議題..."
                  value={userMessage}
                  onChange={(e) => setUserMessage(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  rows={3}
                />
                <div className="flex justify-between items-center">
                  <p className="text-xs text-muted-foreground">
                    💡 純文字題目：直接框選文字複製貼上 | 含圖形題目：Win + Shift + S 截圖後貼上
                  </p>
                  <Button
                    onClick={handleSendMessage}
                    disabled={!userMessage.trim() || chatMutation.isPending}
                  >
                    <Send className="h-4 w-4 mr-2" />
                    發送
                  </Button>
                </div>
              </div>

              {/* 快捷按鈕 */}
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setUserMessage("請介紹民法的基本架構和重要概念")
                  }
                >
                  介紹民法
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setUserMessage("什麼是契約？")}
                >
                  什麼是契約
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setUserMessage("請說明所有權的概念")}
                >
                  所有權概念
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
