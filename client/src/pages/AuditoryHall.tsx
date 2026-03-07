/**
 * 試聽館頁面
 * 貼上任何 YouTube 網址，即可觀看影片並與 AI 助教對話
 * 功能與教材QA影片頁面相同
 */

import { useState, useRef, useEffect, useCallback } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Send, Play, Loader2, ChevronRight, ChevronLeft, RotateCcw, Headphones } from "lucide-react";
import { toast } from "sonner";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";

type Message = { role: "user" | "assistant"; content: string };

// 從 YouTube URL 取得 video ID
function getYouTubeVideoId(url: string): string | null {
  const match = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([\w-]{11})/);
  return match ? match[1] : null;
}

// 判斷是否為 YouTube 連結
function isYouTubeUrl(url: string): boolean {
  return /youtube\.com|youtu\.be/.test(url);
}

export default function AuditoryHall() {
  const [urlInput, setUrlInput] = useState("");
  const [activeUrl, setActiveUrl] = useState("");
  const [videoTitle, setVideoTitle] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [layoutMode, setLayoutMode] = useState<1 | 2 | 3>(2); // 1=3:7, 2=1:1, 3=7:3

  const ytPlayerRef = useRef<any>(null);
  const ytContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const chatMutation = trpc.auditoryHall.chat.useMutation({
    onError: (err) => toast.error(err.message || "發送失敗，請再試一次"),
  });

  // 自動滾動到最新訊息
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // 初始化 YT Player
  const initYTPlayer = useCallback((videoId: string) => {
    const loadPlayer = () => {
      if (!ytContainerRef.current) return;
      if (ytPlayerRef.current) {
        try { ytPlayerRef.current.destroy(); } catch {}
        ytPlayerRef.current = null;
      }
      const YT = (window as any).YT;
      if (!YT || !YT.Player) return;
      ytPlayerRef.current = new YT.Player(ytContainerRef.current, {
        videoId,
        playerVars: { autoplay: 1, rel: 0, modestbranding: 1 },
        events: {
          onReady: (e: any) => e.target.playVideo(),
        },
      });
    };

    if ((window as any).YT?.Player) {
      loadPlayer();
    } else {
      if (!(window as any).onYouTubeIframeAPIReady) {
        const tag = document.createElement("script");
        tag.src = "https://www.youtube.com/iframe_api";
        document.head.appendChild(tag);
      }
      (window as any).onYouTubeIframeAPIReady = loadPlayer;
    }
  }, []);

  // 載入影片
  const handleLoadVideo = () => {
    const url = urlInput.trim();
    if (!url) { toast.error("請輸入 YouTube 網址"); return; }
    if (!isYouTubeUrl(url)) { toast.error("請輸入有效的 YouTube 網址"); return; }
    const videoId = getYouTubeVideoId(url);
    if (!videoId) { toast.error("無法解析 YouTube 影片 ID"); return; }
    setActiveUrl(url);
    setMessages([]);
    // 嘗試從 URL 取得標題（用 oEmbed API）
    fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`)
      .then(r => r.json())
      .then(d => setVideoTitle(d.title || ""))
      .catch(() => setVideoTitle(""));
    initYTPlayer(videoId);
  };

  // 發送訊息
  async function sendMessage(overrideText?: string) {
    const text = overrideText ?? input.trim();
    if (!text) { toast.error("請輸入問題"); return; }
    if (!activeUrl) { toast.error("請先載入影片"); return; }

    const userMessage: Message = { role: "user", content: text };
    setMessages(prev => [...prev, userMessage]);
    setInput("");
    setIsStreaming(true);

    try {
      const response = await chatMutation.mutateAsync({
        videoUrl: activeUrl,
        videoTitle,
        message: text,
        conversationHistory: messages,
      });

      // 流式輸出效果
      let currentContent = "";
      const assistantMessage: Message = { role: "assistant", content: "" };
      setMessages(prev => [...prev, assistantMessage]);
      for (const char of response.response) {
        currentContent += char;
        setMessages(prev => {
          const newMessages = [...prev];
          newMessages[newMessages.length - 1] = { role: "assistant", content: currentContent };
          return newMessages;
        });
        await new Promise(resolve => setTimeout(resolve, 20));
      }
    } catch {
      // 錯誤已由 onError 處理
    } finally {
      setIsStreaming(false);
      setTimeout(() => textareaRef.current?.focus(), 100);
    }
  }

  const videoId = getYouTubeVideoId(activeUrl);

  // 版面比例
  const layoutClasses = {
    1: { left: "w-[30%]", right: "w-[70%]" },
    2: { left: "w-1/2", right: "w-1/2" },
    3: { left: "w-[70%]", right: "w-[30%]" },
  };

  return (
    <div className="flex flex-col h-screen bg-background">
      {/* 頂部：標題 + 網址輸入 */}
      <div className="border-b bg-card px-4 py-3 flex items-center gap-3">
        <div className="flex items-center gap-2 shrink-0">
          <Headphones className="w-5 h-5 text-primary" />
          <span className="font-bold text-base">試聽館</span>
        </div>
        <div className="flex-1 flex gap-2">
          <Input
            placeholder="貼上 YouTube 網址，例如：https://www.youtube.com/watch?v=..."
            value={urlInput}
            onChange={e => setUrlInput(e.target.value)}
            onKeyDown={e => e.key === "Enter" && handleLoadVideo()}
            className="flex-1"
          />
          <Button onClick={handleLoadVideo} className="shrink-0">
            <Play className="w-4 h-4 mr-1" />
            載入影片
          </Button>
        </div>
        {/* 版面切換 */}
        {activeUrl && (
          <div className="flex gap-1 shrink-0">
            {([1, 2, 3] as const).map(mode => (
              <Button
                key={mode}
                variant={layoutMode === mode ? "default" : "outline"}
                size="sm"
                className="text-xs px-2"
                onClick={() => setLayoutMode(mode)}
              >
                {mode === 1 ? "3:7" : mode === 2 ? "1:1" : "7:3"}
              </Button>
            ))}
          </div>
        )}
      </div>

      {/* 主內容區 */}
      {!activeUrl ? (
        // 未載入影片時的引導畫面
        <div className="flex-1 flex flex-col items-center justify-center gap-6 text-center px-4">
          <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center">
            <Headphones className="w-10 h-10 text-primary" />
          </div>
          <div>
            <h2 className="text-2xl font-bold mb-2">歡迎來到試聽館</h2>
            <p className="text-muted-foreground max-w-md">
              貼上任何 YouTube 課程影片網址，即可觀看影片並與 AI 助教互動學習。
              <br />
              不需要購課，隨時試聽！
            </p>
          </div>
          <div className="flex flex-col gap-2 text-sm text-muted-foreground">
            <p>💡 支援所有 YouTube 影片連結</p>
            <p>🤖 AI 助教針對影片主題回答問題</p>
            <p>📚 詳細說明、延伸學習、知識點建立</p>
          </div>
        </div>
      ) : (
        // 已載入影片：左右分割版面
        <div className="flex-1 flex overflow-hidden">
          {/* 左側：影片播放器 */}
          <div className={`${layoutClasses[layoutMode].left} flex flex-col border-r overflow-hidden transition-all duration-300`}>
            {videoTitle && (
              <div className="px-3 py-2 border-b bg-muted/30 text-sm font-medium truncate">
                {videoTitle}
              </div>
            )}
            <div className="flex-1 bg-black flex items-center justify-center">
              <div ref={ytContainerRef} className="w-full h-full" />
            </div>
          </div>

          {/* 右側：AI 對話 */}
          <div className={`${layoutClasses[layoutMode].right} flex flex-col overflow-hidden transition-all duration-300`}>
            {/* 對話標題 */}
            <div className="px-4 py-2 border-b bg-card flex items-center justify-between">
              <span className="text-sm font-medium text-muted-foreground">AI 助教對話</span>
              <Button
                variant="ghost"
                size="sm"
                className="text-xs"
                onClick={() => setMessages([])}
              >
                <RotateCcw className="w-3 h-3 mr-1" />
                清除對話
              </Button>
            </div>

            {/* 訊息列表 */}
            <ScrollArea className="flex-1 px-4 py-3">
              {messages.length === 0 ? (
                <div className="text-center text-muted-foreground text-sm py-8">
                  <p>影片已載入！</p>
                  <p className="mt-1">有任何問題都可以問我 😊</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {messages.map((msg, i) => (
                    <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                      <div className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${
                        msg.role === "user"
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted"
                      }`}>
                        {msg.role === "assistant" ? (
                          <MarkdownRenderer content={msg.content} />
                        ) : (
                          msg.content
                        )}
                      </div>
                    </div>
                  ))}
                  {isStreaming && messages[messages.length - 1]?.role === "user" && (
                    <div className="flex justify-start">
                      <div className="bg-muted rounded-lg px-3 py-2">
                        <Loader2 className="w-4 h-4 animate-spin" />
                      </div>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </ScrollArea>

            {/* 快捷按鈕 */}
            <div className="border-t bg-card px-3 py-2 flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => sendMessage("請提供詳細說明，包含原理、步驟、範例。")} disabled={isStreaming}>
                詳細說明
              </Button>
              <Button variant="outline" size="sm" onClick={() => sendMessage("請提供相關的延伸學習資料和參考資源。")} disabled={isStreaming}>
                延伸學習
              </Button>
              <Button variant="outline" size="sm" onClick={() => sendMessage("請幫我建立這個知識點的學習筆記。")} disabled={isStreaming}>
                知識點建立
              </Button>
            </div>

            {/* 輸入框 */}
            <div className="border-t bg-card p-3">
              <div className="flex gap-2">
                <Textarea
                  ref={textareaRef}
                  placeholder="輸入問題，按 Enter 發送，Shift+Enter 換行..."
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      sendMessage();
                    }
                  }}
                  rows={2}
                  className="flex-1 resize-none text-sm"
                  disabled={isStreaming}
                />
                <Button
                  onClick={() => sendMessage()}
                  disabled={isStreaming || !input.trim()}
                  size="icon"
                  className="self-end"
                >
                  {isStreaming ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
