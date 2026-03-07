/**
 * 試聽館頁面
 * 首頁：顯示播放清單卡片列表
 * 播放頁面：完全比照教材學習區三欄式版型
 *   左側：AI 摘要（可跳轉時間點）
 *   中間：YouTube 播放器 + 一行字幕（可編輯：儲存個人版本 / 提交審核）
 *   右側：AI 對話（快捷按鈕 + 輸入框 + 對話記錄）
 */
import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Send, Loader2, Headphones,
  Play, Sparkles, ArrowLeft,
  ChevronLeft, ChevronRight, MessageSquare, Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

type Message = { role: "user" | "assistant"; content: string };

// 從 YouTube Playlist URL 取得 playlist ID
function getYouTubePlaylistId(url: string): string | null {
  const match = url.match(/[?&]list=([\w-]+)/);
  return match ? match[1] : null;
}

// 將 [HH:MM:SS] 時間戳轉為秒數
function timestampToSeconds(ts: string): number {
  const match = ts.match(/\[?(\d{2}):(\d{2}):(\d{2})\]?/);
  if (!match) return 0;
  return parseInt(match[1]) * 3600 + parseInt(match[2]) * 60 + parseInt(match[3]);
}

// ======= AI 摘要清單元件 =======
function SummaryList({
  summaries,
  seekToTime,
  setMessage,
}: {
  summaries: any[];
  seekToTime: (t: number) => void;
  setMessage: (m: string) => void;
}) {
  return (
    <div className="space-y-2">
      <p className="text-xs text-gray-400 mb-2">點擊「▶ 跳到此處」可跳轉影片時間點</p>
      {summaries.map((s: any, i: number) => (
        <div key={i} className="bg-white border rounded-lg p-2.5">
          <div className="flex gap-2 items-center mb-1.5">
            <button
              className="text-blue-500 text-xs font-mono shrink-0 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded px-1.5 py-0.5 whitespace-nowrap"
              title={`跳到影片 ${s.timestamp}`}
              onClick={() => seekToTime(timestampToSeconds(s.timestamp))}
            >▶ {s.timestamp}</button>
            <p className="flex-1 text-xs font-semibold text-gray-800">{s.title}</p>
          </div>
          <p className="text-xs text-gray-600 leading-relaxed">{s.content}</p>
          <div className="mt-2 pt-2 border-t flex justify-end">
            <button
              className="text-xs px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-600 rounded border border-blue-200"
              onClick={() => setMessage(`關於影片 ${s.timestamp} 「${s.title}」：${s.content}`)}
            >帶入提問框</button>
          </div>
        </div>
      ))}
    </div>
  );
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
      <div className="relative aspect-video bg-muted overflow-hidden">
        {thumbnailUrl ? (
          <img
            src={thumbnailUrl}
            alt={playlist.title}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-primary/10 to-primary/20">
            <Headphones className="w-12 h-12 text-primary/40" />
          </div>
        )}
        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center">
          <div className="w-12 h-12 rounded-full bg-white/90 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-lg">
            <Play className="w-5 h-5 text-primary ml-0.5" />
          </div>
        </div>
        {hasAiSummary && (
          <div className="absolute top-2 right-2">
            <span className="bg-primary/90 text-primary-foreground text-xs px-2 py-0.5 rounded-full flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              AI 摘要
            </span>
          </div>
        )}
      </div>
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

// ==================== 播放頁面（三欄式版型，完全比照教材學習區）====================
function PlaylistPlayer({
  playlist,
  onBack,
}: {
  playlist: any;
  onBack: () => void;
}) {
  const playlistId = playlist.id as number;
  const videoUrl = playlist.youtube_playlist_url || playlist.youtubePlaylistUrl || "";
  const ytPlaylistId = getYouTubePlaylistId(videoUrl);
  const aiSummary = playlist.ai_summary || playlist.aiSummary || "";
  const transcriptText = playlist.transcript_text || playlist.transcriptText || "";

  // ---- 版面狀態 ----
  const [layoutMode, setLayoutMode] = useState<1 | 2 | 3>(1); // 1=3:7, 2=1:1, 3=7:3
  const [leftCollapsed, setLeftCollapsed] = useState(false);

  // ---- 對話狀態 ----
  const [messages, setMessages] = useState<Message[]>([]);
  const [message, setMessage] = useState("");
  const [pastedImage, setPastedImage] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // ---- 字幕狀態 ----
  const [currentSubtitleIndexState, setCurrentSubtitleIndexState] = useState(-1);
  const prevSubtitleIndexForTimerRef = useRef<number>(-1);
  const ytCurrentSecRef = useRef(0);

  // ---- 字幕編輯狀態 ----
  const [editingSubtitleIndex, setEditingSubtitleIndex] = useState<number | null>(null);
  const [editingSubtitleText, setEditingSubtitleText] = useState("");
  const [showSubmitDialog, setShowSubmitDialog] = useState<number | null>(null);
  const [submitReason, setSubmitReason] = useState("");
  const [pendingSubtitleLines, setPendingSubtitleLines] = useState<Set<number>>(new Set());

  // ---- YT Player ----
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ytPlayerRef = useRef<any>(null);
  const ytContainerRef = useRef<HTMLDivElement>(null);

  // ---- Mutations ----
  const chatMutation = trpc.auditoryHall.chat.useMutation();

  // 字幕個人校正
  const { data: myEditsData, refetch: refetchMyEdits } = trpc.transcriptCorrections.getMyEdits.useQuery(
    { materialId: playlistId },
    { enabled: !!playlistId }
  );
  const myEditsMap = useMemo(() => {
    const map: Record<number, string> = {};
    if (myEditsData) {
      for (const edit of myEditsData as any[]) {
        map[edit.line_index] = edit.corrected_text;
      }
    }
    return map;
  }, [myEditsData]);

  const savePersonalEditMutation = trpc.transcriptCorrections.savePersonalEdit.useMutation({
    onSuccess: () => { refetchMyEdits(); toast.success("個人校正已儲存"); },
    onError: () => toast.error("儲存失敗"),
  });

  const submitCorrectionMutation = trpc.transcriptCorrections.submitCorrectionRequest.useMutation({
    onSuccess: (_data, variables) => {
      setShowSubmitDialog(null);
      setSubmitReason("");
      setEditingSubtitleIndex(null);
      setPendingSubtitleLines(prev => new Set([...prev, variables.lineIndex]));
      toast.success("已提交審核，感謝您的貢獻！");
    },
    onError: (err) => {
      if (err.message?.includes("已有待審核")) {
        toast.error("此行字幕已有同學送審，請等待審核完成");
      } else {
        toast.error("提交失敗，請稍後再試");
      }
    },
  });

  // ---- 解析字幕行 ----
  const parsedTranscriptLines = useMemo(() => {
    if (!transcriptText) return [];
    const lines = transcriptText.split("\n").filter((l: string) => l.trim());
    const result = lines.map((line: string, lineIndex: number) => {
      const match = line.match(/^\[(\d{2}:\d{2}:\d{2})\]\s*(.*)$/);
      if (match) {
        return {
          seconds: timestampToSeconds(`[${match[1]}]`),
          text: match[2],
          timestamp: `[${match[1]}]`,
          lineIndex,
          originalText: match[2],
        };
      }
      return null;
    }).filter(Boolean) as Array<{ seconds: number; text: string; timestamp: string; lineIndex: number; originalText: string }>;
    prevSubtitleIndexForTimerRef.current = -1;
    return result;
  }, [transcriptText]);

  // ---- 解析 AI 摘要 ----
  const parsedSummary = useMemo(() => {
    if (!aiSummary) return null;
    try { return JSON.parse(aiSummary); } catch { return null; }
  }, [aiSummary]);

  // ---- 跳轉影片時間點 ----
  const seekToTime = useCallback((seconds: number) => {
    if (ytPlayerRef.current?.seekTo) {
      ytPlayerRef.current.seekTo(seconds, true);
    }
  }, []);

  // ---- 初始化 YT Player ----
  const initYTPlayer = useCallback(() => {
    if (!ytPlaylistId) return;
    const loadPlayer = () => {
      if (!ytContainerRef.current) return;
      if (ytPlayerRef.current) {
        try { ytPlayerRef.current.destroy(); } catch {}
        ytPlayerRef.current = null;
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const YT = (window as any).YT;
      if (!YT || !YT.Player) return;

      let timer: ReturnType<typeof setInterval> | null = null;

      ytPlayerRef.current = new YT.Player(ytContainerRef.current, {
        playerVars: {
          listType: "playlist",
          list: ytPlaylistId,
          autoplay: 0,
          rel: 0,
          modestbranding: 1,
        },
        events: {
          onReady: () => {
            // 每 500ms 輪詢當前時間，同步字幕
            timer = setInterval(() => {
              try {
                const t = ytPlayerRef.current?.getCurrentTime?.();
                if (typeof t === "number") {
                  ytCurrentSecRef.current = Math.floor(t);
                  const sec = Math.floor(t);
                  const lines = parsedTranscriptLines;
                  if (!lines.length) return;
                  let idx = 0;
                  for (let i = 0; i < lines.length; i++) {
                    if (lines[i].seconds <= sec) idx = i;
                    else break;
                  }
                  if (idx !== prevSubtitleIndexForTimerRef.current) {
                    prevSubtitleIndexForTimerRef.current = idx;
                    setCurrentSubtitleIndexState(idx);
                  }
                }
              } catch {}
            }, 500);
          },
        },
      });

      return () => {
        if (timer) clearInterval(timer);
      };
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if ((window as any).YT?.Player) {
      loadPlayer();
    } else {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (!(window as any).onYouTubeIframeAPIReady) {
        const tag = document.createElement("script");
        tag.src = "https://www.youtube.com/iframe_api";
        document.head.appendChild(tag);
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const prev = (window as any).onYouTubeIframeAPIReady;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (window as any).onYouTubeIframeAPIReady = () => {
        if (prev) prev();
        loadPlayer();
      };
    }
  }, [ytPlaylistId, parsedTranscriptLines]);

  useEffect(() => {
    initYTPlayer();
    return () => {
      if (ytPlayerRef.current) {
        try { ytPlayerRef.current.destroy(); } catch {}
        ytPlayerRef.current = null;
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ytPlaylistId]);

  // ---- 截圖貼上 ----
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (!file) continue;
          const reader = new FileReader();
          reader.onload = (ev) => {
            setPastedImage(ev.target?.result as string);
          };
          reader.readAsDataURL(file);
          e.preventDefault();
          break;
        }
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, []);

  // ---- 自動滾動對話 ----
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // ---- 發送訊息 ----
  const handleSendMessage = async (customMessage?: string) => {
    const msg = (customMessage || message).trim();
    if (!msg && !pastedImage) return;
    if (chatMutation.isPending) return;

    const userContent = msg || (pastedImage ? "[截圖]" : "");
    setMessage("");
    const imgToSend = pastedImage;
    setPastedImage(null);

    const userMsg: Message = { role: "user", content: userContent };
    const currentMessages = [...messages, userMsg];
    setMessages(currentMessages);

    try {
      const result = await chatMutation.mutateAsync({
        videoUrl: videoUrl || "https://www.youtube.com",
        videoTitle: playlist.title || "課程影片",
        message: userContent,
        aiSummary: aiSummary || undefined,
        transcriptText: transcriptText || undefined,
        conversationHistory: messages.map(m => ({ role: m.role, content: m.content })),
      });
      setMessages(prev => [...prev, { role: "assistant", content: result.response }]);
    } catch (err: any) {
      toast.error(err?.message || "發送失敗，請再試一次");
      setMessages(prev => prev.slice(0, -1));
    }
  };

  // ---- 版面寬度 ----
  const layoutStyles = {
    1: { left: "20%", center: "48%", right: "32%" },
    2: { left: "25%", center: "40%", right: "35%" },
    3: { left: "30%", center: "35%", right: "35%" },
  };
  const widths = layoutStyles[layoutMode];

  const currentSubtitleIndex = currentSubtitleIndexState;

  return (
    <div className="flex flex-col" style={{ height: "calc(100vh - 64px)" }}>

      {/* ===== 主要三欄內容 ===== */}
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

        {/* ===== 左側：AI 摘要 ===== */}
        {!leftCollapsed && (
          <div
            className="border-r bg-gray-50 flex flex-col shrink-0"
            style={{ width: widths.left, overflow: "hidden" }}
          >
            {/* 標題列 */}
            <div className="px-3 pt-3 pb-2 border-b bg-gray-50 shrink-0">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-blue-600" />
                  <span className="text-sm font-semibold text-gray-700">AI 摘要</span>
                </div>
                <button
                  className="text-gray-400 hover:text-gray-600 p-1 rounded"
                  title="收起左側欄"
                  onClick={() => setLeftCollapsed(true)}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs text-gray-400 mt-1">點擊「▶ 跳到此處」可跳轉影片時間點</p>
            </div>

            {/* 摘要內容 */}
            <div className="flex-1 overflow-y-auto px-3 py-3">
              {!parsedSummary?.summaries?.length ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <span className="text-3xl mb-3">📝</span>
                  <p className="text-sm text-gray-500">尚未生成摘要</p>
                  <p className="text-xs text-gray-400 mt-1">請到後台試聽館管理上傳字幕生成</p>
                </div>
              ) : (
                <SummaryList
                  summaries={parsedSummary.summaries}
                  seekToTime={seekToTime}
                  setMessage={setMessage}
                />
              )}
            </div>
          </div>
        )}

        {/* ===== 中間：影片欄 ===== */}
        <div
          className="bg-gray-900 text-white flex-shrink-0 flex flex-col"
          style={{ width: widths.center, overflow: "hidden", height: "100%" }}
        >
          {/* 第一行：標題 + 返回按鈕 */}
          <div className="flex items-center justify-between px-3 pt-1.5 pb-0.5">
            <span className="text-sm font-medium flex items-center gap-2 truncate">
              <button
                className="text-gray-400 hover:text-white mr-1"
                onClick={onBack}
                title="返回播放清單"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              🎬 {playlist.title || "試聽館"}
            </span>
          </div>

          {/* 第二行：版面切換按鈕 */}
          <div className="flex items-center gap-1 px-3 pb-1.5">
            {([1, 2, 3] as const).map((mode) => {
              const labels: Record<number, string> = { 1: "3:7", 2: "1:1", 3: "7:3" };
              const hints: Record<number, string> = {
                1: "邊上課邊對話",
                2: "影片與對話各半",
                3: "影片加字幕為主",
              };
              return (
                <button
                  key={mode}
                  title={hints[mode]}
                  className={`text-xs px-2 py-0.5 rounded transition-colors ${
                    layoutMode === mode
                      ? "bg-blue-600 text-white"
                      : "text-gray-400 hover:text-white hover:bg-gray-700"
                  }`}
                  onClick={() => setLayoutMode(mode)}
                >
                  {labels[mode]}
                </button>
              );
            })}
          </div>

          {/* 影片內容區塊 */}
          <div className="flex-1 flex flex-col">
            {/* YouTube 播放器 */}
            <div style={{ width: "100%", aspectRatio: "16/9" }}>
              {ytPlaylistId ? (
                <div
                  ref={ytContainerRef}
                  id="yt-auditory-player"
                  style={{ width: "100%", height: "100%" }}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gray-800">
                  <div className="text-center text-gray-400">
                    <Headphones className="w-12 h-12 mx-auto mb-2 opacity-30" />
                    <p className="text-sm">無效的播放清單連結</p>
                  </div>
                </div>
              )}
            </div>

            {/* 字幕區塊（一次一行，可編輯） */}
            {parsedTranscriptLines.length > 0 && (
              <div className="bg-gray-900 border-t border-gray-700" style={{ width: "100%" }}>
                <div className="flex items-center px-2 py-1">
                  <span className="text-xs text-gray-400">📝 字幕</span>
                </div>
                <div className="px-3 pb-3">
                  {(() => {
                    const line = parsedTranscriptLines[currentSubtitleIndex];
                    if (!line) return (
                      <p className="text-gray-500 text-sm text-center py-2">等待播放...</p>
                    );
                    const myEdit = myEditsMap[line.lineIndex];
                    const displayText = myEdit ?? line.text;
                    const isEditing = editingSubtitleIndex === currentSubtitleIndex;

                    if (isEditing) {
                      return (
                        <div className="flex flex-col gap-1">
                          <input
                            className="w-full bg-gray-700 text-white text-sm rounded px-2 py-1 border border-blue-500 outline-none"
                            value={editingSubtitleText}
                            onChange={e => setEditingSubtitleText(e.target.value)}
                            autoFocus
                            onKeyDown={e => { if (e.key === "Escape") setEditingSubtitleIndex(null); }}
                          />
                          <div className="flex gap-1 justify-end">
                            <button
                              className="text-[10px] text-gray-400 hover:text-gray-200 px-1"
                              onClick={() => { setEditingSubtitleIndex(null); setShowSubmitDialog(null); }}
                            >取消</button>
                            <button
                              className="text-[10px] bg-blue-600 hover:bg-blue-500 text-white px-2 py-0.5 rounded"
                              onClick={() => {
                                savePersonalEditMutation.mutate({
                                  materialId: playlistId,
                                  lineIndex: line.lineIndex,
                                  timestamp: line.timestamp,
                                  originalText: line.originalText,
                                  correctedText: editingSubtitleText,
                                });
                                setEditingSubtitleIndex(null);
                              }}
                            >儲存個人版本</button>
                            <button
                              className="text-[10px] bg-orange-600 hover:bg-orange-500 text-white px-2 py-0.5 rounded"
                              onClick={() => setShowSubmitDialog(currentSubtitleIndex)}
                            >提交審核</button>
                          </div>
                          {showSubmitDialog === currentSubtitleIndex && (
                            <div className="bg-gray-700 rounded p-2 border border-orange-500">
                              <p className="text-[10px] text-orange-300 mb-1">提交給管理者審核，通過後將覆蓋所有人的字幕</p>
                              <input
                                className="w-full bg-gray-600 text-white text-xs rounded px-1 py-0.5 border border-gray-500 outline-none mb-1"
                                placeholder="校正理由（選填）"
                                value={submitReason}
                                onChange={e => setSubmitReason(e.target.value)}
                              />
                              <div className="flex gap-1 justify-end">
                                <button
                                  className="text-[10px] text-gray-400 hover:text-gray-200 px-1"
                                  onClick={() => setShowSubmitDialog(null)}
                                >取消</button>
                                <button
                                  className="text-[10px] bg-orange-600 hover:bg-orange-500 text-white px-2 py-0.5 rounded"
                                  onClick={() => {
                                    submitCorrectionMutation.mutate({
                                      materialId: playlistId,
                                      lineIndex: line.lineIndex,
                                      timestamp: line.timestamp,
                                      originalText: line.originalText,
                                      correctedText: editingSubtitleText || displayText,
                                      reason: submitReason,
                                    });
                                  }}
                                  disabled={submitCorrectionMutation.isPending}
                                >
                                  {submitCorrectionMutation.isPending ? "提交中..." : "確認提交"}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    }

                    // 顯示模式
                    return (
                      <div className="flex items-center gap-2 px-1">
                        <p className="text-yellow-300 text-base font-bold leading-relaxed select-none flex-1 text-center">
                          {displayText}
                          {myEdit && <span className="ml-1 text-[10px] text-green-400">[已校正]</span>}
                        </p>
                        {pendingSubtitleLines.has(line.lineIndex) ? (
                          <div className="flex-shrink-0 flex flex-col items-center text-orange-400 cursor-not-allowed" title="此行字幕已送審，待審核中">
                            <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
                              <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                            </svg>
                            <span className="text-[9px] mt-0.5">審核中</span>
                          </div>
                        ) : (
                          <button
                            title="更正字幕"
                            className="flex-shrink-0 flex flex-col items-center text-gray-400 hover:text-yellow-300 transition-colors"
                            onClick={() => {
                              if (ytPlayerRef.current?.pauseVideo) ytPlayerRef.current.pauseVideo();
                              setEditingSubtitleIndex(currentSubtitleIndex);
                              setEditingSubtitleText(displayText);
                            }}
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                            </svg>
                            <span className="text-[9px] mt-0.5">更正</span>
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ===== 右側：AI 對話 ===== */}
        <div
          className="flex-1 flex flex-col min-w-0 bg-white"
          style={{ overflow: "hidden" }}
        >
          {/* 對話區標題列 */}
          <div className="border-b px-4 py-2 flex items-center justify-between bg-white flex-shrink-0">
            <span className="text-sm font-medium text-gray-700 flex items-center gap-1.5">
              <MessageSquare className="h-4 w-4 text-blue-600" />
              對話記錄
              {messages.length > 0 && (
                <span className="text-xs text-gray-400">（{Math.floor(messages.length / 2)} 則對話）</span>
              )}
            </span>
            {messages.length > 0 && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-gray-400 hover:text-red-500 hover:bg-red-50 h-7 px-2 gap-1"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span className="text-xs">清除對話</span>
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>確認清除對話？</AlertDialogTitle>
                    <AlertDialogDescription>
                      這將清除您與此播放清單的所有對話記錄，此操作無法復原。
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>取消</AlertDialogCancel>
                    <AlertDialogAction
                      className="bg-red-500 hover:bg-red-600"
                      onClick={() => setMessages([])}
                    >
                      確認清除
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </div>

          {/* 輸入區（在上方，永遠可見） */}
          <div className="border-b-2 border-blue-200 p-3 bg-blue-50 space-y-2 flex-shrink-0">
            {/* 快捷按鈕 */}
            <div className="grid grid-cols-4 gap-1.5">
              {(() => {
                const lastAiMsg = [...messages].reverse().find(m => m.role === "assistant");
                const lastTopic = lastAiMsg
                  ? lastAiMsg.content.replace(/\n|\r/g, " ").trim().slice(0, 80)
                  : "";
                const topicSuffix = lastTopic
                  ? `（針對剛才說明的內容：「${lastTopic}${lastTopic.length >= 80 ? "..." : ""}」）`
                  : "";
                return [
                  { label: "來個小測驗", msg: `來個小測驗${topicSuffix}` },
                  { label: "舉個實例", msg: `舉個實例${topicSuffix}` },
                  { label: "深入解釋", msg: `深入解釋${topicSuffix}` },
                  { label: "相關概念", msg: `相關概念${topicSuffix}` },
                ].map(({ label, msg: quickMsg }) => (
                  <Button
                    key={label}
                    variant="outline"
                    size="sm"
                    className="justify-center text-xs h-7 px-1"
                    disabled={chatMutation.isPending}
                    onClick={() => handleSendMessage(quickMsg)}
                  >
                    {chatMutation.isPending ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : label}
                  </Button>
                ));
              })()}
            </div>

            {/* 截圖預覽 */}
            {pastedImage && (
              <div className="mb-1 relative inline-block">
                <img src={pastedImage} alt="貼上的截圖" className="max-h-20 rounded border border-gray-300 object-contain" />
                <button
                  className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full w-5 h-5 flex items-center justify-center text-xs hover:bg-red-600"
                  onClick={() => setPastedImage(null)}
                  title="移除截圖"
                >×</button>
              </div>
            )}

            {/* 輸入框 */}
            <div className="flex gap-2 items-end">
              <Textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSendMessage();
                  }
                }}
                placeholder="輸入問題或貼上截圖（Ctrl+V）…按 Enter 發送，Shift+Enter 換行"
                disabled={chatMutation.isPending}
                className="flex-1 resize-none min-h-[44px] max-h-[120px] border-2 border-blue-300 focus:border-blue-500 bg-white text-gray-800 placeholder:text-gray-400 rounded-lg shadow-sm"
                rows={1}
              />
              <Button
                onClick={() => handleSendMessage()}
                disabled={(!message.trim() && !pastedImage) || chatMutation.isPending}
                className="shrink-0"
              >
                {chatMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </Button>
            </div>
            <p className="text-xs text-blue-500 font-medium">📸 可截圖影片板書後貼上（Ctrl+V）直接提問！</p>
          </div>

          {/* 對話記錄 */}
          <ScrollArea className="flex-1 p-4" style={{ minHeight: "200px" }}>
            {messages.length === 0 ? (
              <div className="flex items-center justify-center h-full text-center">
                <div>
                  <Headphones className="w-10 h-10 mx-auto text-gray-200 mb-2" />
                  <p className="text-sm text-gray-400">還沒有對話記錄</p>
                  <p className="text-xs text-gray-400 mt-1">有任何問題都可以問 AI 助教 😊</p>
                  {(aiSummary || transcriptText) && (
                    <p className="text-xs text-blue-500 mt-1">✨ 此播放清單有課程資料，AI 可精準回答</p>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {messages.map((msg, index) => (
                  <div
                    key={index}
                    className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    <div className={`max-w-[85%] ${msg.role === "assistant" ? "w-full" : ""}`}>
                      <div
                        className={`rounded-lg px-4 py-3 ${
                          msg.role === "user"
                            ? "bg-blue-600 text-white"
                            : "bg-gray-100 text-gray-900"
                        }`}
                      >
                        {msg.role === "assistant" ? (
                          <MarkdownRenderer content={msg.content} />
                        ) : (
                          <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                {/* AI 思考動畫 */}
                {chatMutation.isPending && (
                  <div className="flex justify-start">
                    <div className="flex items-center gap-3 bg-gray-100 rounded-2xl px-5 py-3.5 shadow-sm">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="block w-2.5 h-2.5 rounded-full bg-blue-500"
                          style={{ animation: "thinkingBounce 1.2s ease-in-out infinite", animationDelay: "0ms" }}
                        />
                        <span
                          className="block w-2.5 h-2.5 rounded-full bg-blue-400"
                          style={{ animation: "thinkingBounce 1.2s ease-in-out infinite", animationDelay: "200ms" }}
                        />
                        <span
                          className="block w-2.5 h-2.5 rounded-full bg-blue-300"
                          style={{ animation: "thinkingBounce 1.2s ease-in-out infinite", animationDelay: "400ms" }}
                        />
                      </div>
                      <span className="text-sm text-gray-500 font-medium">AI 思考中…</span>
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>
            )}
          </ScrollArea>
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

  const categories = Array.from(
    new Set((playlists || []).map((p: any) => p.category).filter(Boolean))
  ) as string[];

  const filteredPlaylists = (playlists || []).filter((p: any) =>
    categoryFilter === "all" || p.category === categoryFilter
  );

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

  return (
    <div className="h-full flex flex-col overflow-hidden">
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
