/**
 * 試聽館頁面
 * 首頁：顯示播放清單卡片列表
 * 播放頁面：左側 AI 摘要 + 中間 YT 播放器+字幕 + 右側 AI 對話
 * 比照教材學習區版型
 */
import { useState, useRef, useEffect, useCallback } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Send, Loader2, RotateCcw, Headphones,
  Play, Sparkles, ArrowLeft, FileText,
  ChevronLeft, ChevronRight, BookOpen,
} from "lucide-react";
import { toast } from "sonner";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";

type Message = { role: "user" | "assistant"; content: string };

// 從 YouTube Playlist URL 取得 playlist ID
function getYouTubePlaylistId(url: string): string | null {
  const match = url.match(/[?&]list=([\w-]+)/);
  return match ? match[1] : null;
}

// ==================== 播放清單卡片 ====================
function PlaylistCard({
  playlist,
  onClick,
}: {
  playlist: any;
  onClick: () => void;
}) {
  const categoryColors: Record<string, string> = {
    "數學": "bg-blue-100 text-blue-700",
    "英文": "bg-green-100 text-green-700",
    "物理": "bg-purple-100 text-purple-700",
    "化學": "bg-orange-100 text-orange-700",
    "歷史": "bg-yellow-100 text-yellow-700",
    "地理": "bg-teal-100 text-teal-700",
  };
  const categoryClass = playlist.category
    ? (categoryColors[playlist.category] || "bg-gray-100 text-gray-700")
    : "bg-gray-100 text-gray-700";

  const thumbnailUrl = playlist.thumbnail_url || playlist.thumbnailUrl;
  const hasAiSummary = !!(playlist.ai_summary || playlist.aiSummary);

  return (
    <div
      className="group bg-card border rounded-xl overflow-hidden cursor-pointer hover:shadow-md transition-all duration-200 hover:border-primary/40"
      onClick={onClick}
    >
      {/* 縮圖 */}
      <div className="relative aspect-video bg-muted overflow-hidden">
        {thumbnailUrl ? (
          <img
            src={thumbnailUrl}
            alt={playlist.title}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = "none";
            }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-primary/10 to-primary/20">
            <Headphones className="w-12 h-12 text-primary/40" />
          </div>
        )}
        {/* 播放按鈕覆蓋層 */}
        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center">
          <div className="w-12 h-12 rounded-full bg-white/90 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-lg">
            <Play className="w-5 h-5 text-primary ml-0.5" />
          </div>
        </div>
        {/* AI 摘要標籤 */}
        {hasAiSummary && (
          <div className="absolute top-2 right-2">
            <span className="bg-primary/90 text-primary-foreground text-xs px-2 py-0.5 rounded-full flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              AI 摘要
            </span>
          </div>
        )}
      </div>
      {/* 資訊 */}
      <div className="p-3">
        <h3 className="font-semibold text-sm line-clamp-2 mb-1 group-hover:text-primary transition-colors">
          {playlist.title}
        </h3>
        {playlist.description && (
          <p className="text-xs text-muted-foreground line-clamp-2 mb-2">
            {playlist.description}
          </p>
        )}
        <div className="flex items-center justify-between">
          {playlist.category && (
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${categoryClass}`}>
              {playlist.category}
            </span>
          )}
          <span className="text-xs text-muted-foreground ml-auto flex items-center gap-1">
            <Play className="w-3 h-3" />
            播放清單
          </span>
        </div>
      </div>
    </div>
  );
}

// ==================== 播放頁面（三欄式版型）====================
function PlaylistPlayer({
  playlist,
  onBack,
}: {
  playlist: any;
  onBack: () => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [layoutMode, setLayoutMode] = useState<1 | 2 | 3>(1);
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [leftTab, setLeftTab] = useState<"summary" | "transcript">("summary");
  const ytPlayerRef = useRef<any>(null);
  const ytContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const videoUrl = playlist.youtube_playlist_url || playlist.youtubePlaylistUrl || "";
  const playlistId = getYouTubePlaylistId(videoUrl);
  const aiSummary = playlist.ai_summary || playlist.aiSummary || "";
  const transcriptText = playlist.transcript_text || playlist.transcriptText || "";
  const hasContent = !!(aiSummary || transcriptText);

  // 字幕行（去除時間戳，只顯示文字）
  const transcriptLines = transcriptText
    ? transcriptText
        .split("\n")
        .map((line: string) => line.replace(/^\[\d{2}:\d{2}:\d{2}\]\s*/, "").trim())
        .filter((line: string) => line.length > 0)
    : [];

  const chatMutation = trpc.auditoryHall.chat.useMutation();

  // 自動滾動
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // 初始化 YT Player
  const initYTPlayer = useCallback(() => {
    if (!playlistId) return;
    const loadPlayer = () => {
      if (!ytContainerRef.current) return;
      if (ytPlayerRef.current) {
        try { ytPlayerRef.current.destroy(); } catch {}
        ytPlayerRef.current = null;
      }
      const YT = (window as any).YT;
      if (!YT || !YT.Player) return;
      ytPlayerRef.current = new YT.Player(ytContainerRef.current, {
        playerVars: {
          listType: "playlist",
          list: playlistId,
          autoplay: 0,
          rel: 0,
          modestbranding: 1,
        },
        events: { onReady: () => {} },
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
  }, [playlistId]);

  useEffect(() => {
    initYTPlayer();
    return () => {
      if (ytPlayerRef.current) {
        try { ytPlayerRef.current.destroy(); } catch {}
        ytPlayerRef.current = null;
      }
    };
  }, [initYTPlayer]);

  // 發送訊息
  const sendMessage = async (customMessage?: string) => {
    const msg = (customMessage || input).trim();
    if (!msg || isStreaming) return;
    setInput("");
    const userMsg: Message = { role: "user", content: msg };
    const currentMessages = [...messages, userMsg];
    setMessages(currentMessages);
    setIsStreaming(true);
    try {
      const result = await chatMutation.mutateAsync({
        videoUrl: videoUrl || "https://www.youtube.com",
        videoTitle: playlist.title || "課程影片",
        message: msg,
        aiSummary: aiSummary || undefined,
        transcriptText: transcriptText || undefined,
        conversationHistory: messages.map(m => ({ role: m.role, content: m.content })),
      });
      setMessages(prev => [...prev, { role: "assistant", content: result.response }]);
    } catch (err: any) {
      toast.error(err?.message || "發送失敗，請再試一次");
      setMessages(prev => prev.slice(0, -1)); // 移除失敗的用戶訊息
    } finally {
      setIsStreaming(false);
    }
  };

  // 版面比例（左側AI摘要 : 中間影片 : 右側AI對話）
  // 1 = 3:7 (左小右大影片), 2 = 1:1 (均等), 3 = 7:3 (左大右小影片)
  const layoutStyles = {
    1: { left: "20%", center: "50%", right: "30%" },  // 3:7 左側窄，影片+右側寬
    2: { left: "25%", center: "40%", right: "35%" },  // 1:1 均等
    3: { left: "30%", center: "35%", right: "35%" },  // 7:3 左側寬
  };
  const widths = layoutStyles[layoutMode];

  return (
    <div className="flex flex-col" style={{ height: "calc(100vh - 64px)" }}>
      {/* 頂部工具列 */}
      <div className="flex items-center gap-2 px-3 py-2 border-b bg-card shrink-0">
        <Button variant="ghost" size="sm" onClick={onBack} className="gap-1 shrink-0">
          <ArrowLeft className="w-4 h-4" />
          返回
        </Button>
        <div className="flex-1 min-w-0">
          <span className="text-sm font-medium truncate block">{playlist.title}</span>
          {playlist.category && (
            <span className="text-xs text-muted-foreground">{playlist.category}</span>
          )}
        </div>
        {/* 版面切換 */}
        <div className="flex gap-1 shrink-0">
          {([1, 2, 3] as const).map((mode) => (
            <Button
              key={mode}
              variant={layoutMode === mode ? "default" : "outline"}
              size="sm"
              className="text-xs px-2 py-1 h-7"
              onClick={() => setLayoutMode(mode)}
            >
              {mode === 1 ? "3:7" : mode === 2 ? "1:1" : "7:3"}
            </Button>
          ))}
        </div>
      </div>

      {/* 主要三欄內容 */}
      <div className="flex-1 flex overflow-hidden">
        {/* 左側收起按鈕（收起時顯示） */}
        {leftCollapsed && (
          <div className="flex flex-col items-center pt-4 border-r bg-gray-50 w-10 shrink-0">
            <button
              className="text-gray-400 hover:text-blue-600 p-1 rounded"
              title="展開左側欄"
              onClick={() => setLeftCollapsed(false)}
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        )}

        {/* 左側：AI 摘要 / 字幕 */}
        {!leftCollapsed && (
          <div className="border-r bg-gray-50 flex flex-col shrink-0 transition-all duration-200"
            style={{ width: widths.left, overflowY: "auto" }}>
            {/* Tab 標題列 */}
            <div className="px-3 pt-3 pb-0 border-b bg-gray-50 shrink-0">
              <div className="flex items-center justify-between mb-2">
                <div className="flex gap-1">
                  {hasContent && (
                    <>
                      <button
                        className={`px-3 py-1.5 text-sm font-medium rounded-t border-b-2 transition-colors ${
                          leftTab === "summary" ? "border-blue-600 text-blue-600" : "border-transparent text-gray-500 hover:text-gray-700"
                        }`}
                        onClick={() => setLeftTab("summary")}
                      >
                        <span className="flex items-center gap-1">
                          <Sparkles className="w-3.5 h-3.5" />
                          AI 摘要
                        </span>
                      </button>
                      {transcriptLines.length > 0 && (
                        <button
                          className={`px-3 py-1.5 text-sm font-medium rounded-t border-b-2 transition-colors ${
                            leftTab === "transcript" ? "border-blue-600 text-blue-600" : "border-transparent text-gray-500 hover:text-gray-700"
                          }`}
                          onClick={() => setLeftTab("transcript")}
                        >
                          <span className="flex items-center gap-1">
                            <FileText className="w-3.5 h-3.5" />
                            字幕
                          </span>
                        </button>
                      )}
                    </>
                  )}
                  {!hasContent && (
                    <span className="px-3 py-1.5 text-sm font-medium text-gray-500 flex items-center gap-1">
                      <BookOpen className="w-3.5 h-3.5" />
                      課程資訊
                    </span>
                  )}
                </div>
                <button
                  className="text-gray-400 hover:text-gray-600 p-1 rounded"
                  title="收起左側欄"
                  onClick={() => setLeftCollapsed(true)}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* 左側內容 */}
            <div className="flex-1 overflow-y-auto p-3">
              {!hasContent ? (
                <div className="text-center py-8 text-gray-400">
                  <Sparkles className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">尚無 AI 摘要</p>
                  <p className="text-xs mt-1">管理員可在後台上傳字幕生成摘要</p>
                </div>
              ) : leftTab === "summary" ? (
                <div className="space-y-2">
                  {aiSummary ? (
                    <div className="text-sm leading-relaxed">
                      <MarkdownRenderer content={aiSummary} />
                    </div>
                  ) : (
                    <div className="text-center py-8 text-gray-400">
                      <Sparkles className="w-8 h-8 mx-auto mb-2 opacity-30" />
                      <p className="text-sm">尚無 AI 摘要</p>
                      <p className="text-xs mt-1">可切換查看字幕內容</p>
                    </div>
                  )}
                </div>
              ) : (
                /* 字幕列表（不帶時間戳） */
                <div className="space-y-1">
                  {transcriptLines.map((line: string, i: number) => (
                    <p
                      key={i}
                      className="text-sm text-gray-700 leading-relaxed py-1 px-2 rounded hover:bg-blue-50 cursor-default"
                    >
                      {line}
                    </p>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 中間：YouTube 播放器 */}
        <div className="flex flex-col border-r overflow-hidden" style={{ width: widths.center }}>
          {/* 影片區 */}
          <div className="flex-1 bg-black flex items-center justify-center min-h-0">
            {playlistId ? (
              <div ref={ytContainerRef} className="w-full h-full" />
            ) : (
              <div className="text-white/60 text-center p-8">
                <Headphones className="w-16 h-16 mx-auto mb-4 opacity-30" />
                <p className="text-lg font-medium mb-1">無效的播放清單連結</p>
                <p className="text-sm opacity-60">請確認 YouTube Playlist URL 格式正確</p>
              </div>
            )}
          </div>
        </div>

        {/* 右側：AI 對話 */}
        <div className="flex flex-col overflow-hidden shrink-0" style={{ width: widths.right }}>
          {/* 標題列 */}
          <div className="px-3 py-2 border-b bg-card shrink-0">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-primary" />
              <span className="text-sm font-medium">AI 對話</span>
              <Button
                variant="ghost"
                size="sm"
                className="ml-auto h-6 px-2 text-xs text-muted-foreground"
                onClick={() => setMessages([])}
              >
                <RotateCcw className="w-3 h-3 mr-1" />
                清除
              </Button>
            </div>
          </div>

          {/* 訊息列表 */}
          <ScrollArea className="flex-1 px-3 py-3">
            {messages.length === 0 ? (
              <div className="text-center text-muted-foreground text-sm py-8 space-y-2">
                <Headphones className="w-10 h-10 mx-auto text-muted-foreground/40" />
                <p className="font-medium">開始觀看影片</p>
                <p className="text-xs">有任何問題都可以問 AI 助教 😊</p>
                {hasContent && (
                  <p className="text-xs text-primary">✨ 此播放清單有課程資料，AI 可精準回答</p>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {messages.map((msg, i) => (
                  <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[90%] rounded-lg px-3 py-2 text-sm ${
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
                {isStreaming && (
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
          <div className="border-t bg-card px-3 py-2 flex flex-wrap gap-1.5 shrink-0">
            <Button variant="outline" size="sm" className="text-xs h-7"
              onClick={() => sendMessage("請提供詳細說明，包含原理、步驟、範例。")}
              disabled={isStreaming}>
              詳細說明
            </Button>
            <Button variant="outline" size="sm" className="text-xs h-7"
              onClick={() => sendMessage("請提供相關的延伸學習資料和參考資源。")}
              disabled={isStreaming}>
              延伸學習
            </Button>
            <Button variant="outline" size="sm" className="text-xs h-7"
              onClick={() => sendMessage("請幫我建立這個知識點的學習筆記。")}
              disabled={isStreaming}>
              知識點建立
            </Button>
          </div>

          {/* 輸入框 */}
          <div className="border-t bg-card p-3 shrink-0">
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
    </div>
  );
}

// ==================== 主頁面 ====================
export default function AuditoryHall() {
  const [selectedPlaylist, setSelectedPlaylist] = useState<any>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  const { data: playlists, isLoading } = trpc.auditoryHall.listPlaylists.useQuery(undefined, {
    refetchOnWindowFocus: false,
  });

  // 取得所有分類
  const categories = Array.from(
    new Set((playlists || []).map((p: any) => p.category).filter(Boolean))
  ) as string[];

  // 篩選
  const filteredPlaylists = (playlists || []).filter((p: any) =>
    categoryFilter === "all" || p.category === categoryFilter
  );

  // 如果選了播放清單，顯示播放頁面
  if (selectedPlaylist) {
    return (
      <div style={{ height: "100vh", overflow: "hidden" }}>
        <PlaylistPlayer
          playlist={selectedPlaylist}
          onBack={() => setSelectedPlaylist(null)}
        />
      </div>
    );
  }

  // 首頁：播放清單卡片列表
  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* 頂部標題區 */}
      <div className="px-6 py-4 border-b bg-card shrink-0">
        <div className="flex items-center gap-3 mb-1">
          <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center">
            <Headphones className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-lg font-bold">試聽館</h1>
            <p className="text-xs text-muted-foreground">精選課程播放清單，搭配 AI 助教互動學習</p>
          </div>
        </div>
      </div>

      {/* 分類篩選 */}
      {categories.length > 0 && (
        <div className="px-6 py-3 border-b bg-muted/30 shrink-0">
          <div className="flex gap-2 flex-wrap">
            <Button
              variant={categoryFilter === "all" ? "default" : "outline"}
              size="sm"
              className="h-7 text-xs"
              onClick={() => setCategoryFilter("all")}
            >
              全部
            </Button>
            {categories.map((cat) => (
              <Button
                key={cat}
                variant={categoryFilter === cat ? "default" : "outline"}
                size="sm"
                className="h-7 text-xs"
                onClick={() => setCategoryFilter(cat)}
              >
                {cat}
              </Button>
            ))}
          </div>
        </div>
      )}

      {/* 播放清單卡片列表 */}
      <ScrollArea className="flex-1">
        <div className="p-6">
          {isLoading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
            </div>
          ) : filteredPlaylists.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <Headphones className="w-16 h-16 mx-auto mb-4 opacity-20" />
              <p className="text-lg font-medium mb-1">尚無播放清單</p>
              <p className="text-sm">管理員可在後台新增 YouTube 播放清單</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredPlaylists.map((playlist: any) => (
                <PlaylistCard
                  key={playlist.id}
                  playlist={playlist}
                  onClick={() => setSelectedPlaylist(playlist)}
                />
              ))}
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
