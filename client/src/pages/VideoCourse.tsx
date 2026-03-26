import { useState, useRef, useEffect, useCallback } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  ChevronLeft,
  MessageCircleQuestion,
  CheckCircle2,
  Clock,
  BookOpen,
  Video,
  Loader2,
  Send,
  Camera,
  X,
  ImageIcon,
} from "lucide-react";
import { Streamdown } from "streamdown";
import { useLocation } from "wouter";

type View = "courses" | "course-detail" | "unit-player";

// ==================== 圖片裁切元件 ====================
function ImageCropper({
  src,
  onConfirm,
  onCancel,
}: {
  src: string;
  onConfirm: (croppedDataUrl: string) => void;
  onCancel: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [crop, setCrop] = useState({ x: 20, y: 20, w: 260, h: 160 });
  const [dragging, setDragging] = useState<null | { type: string; startX: number; startY: number; origCrop: typeof crop }>(null);
  const [imgSize, setImgSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      const maxW = Math.min(img.naturalWidth, 600);
      const scale = maxW / img.naturalWidth;
      const dispW = maxW;
      const dispH = img.naturalHeight * scale;
      setImgSize({ w: dispW, h: dispH });
      setCrop({ x: Math.round(dispW * 0.05), y: Math.round(dispH * 0.05), w: Math.round(dispW * 0.9), h: Math.round(dispH * 0.9) });
    };
    img.src = src;
  }, [src]);

  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

  const getHandle = (mx: number, my: number) => {
    const { x, y, w, h } = crop;
    const r = 10;
    if (Math.abs(mx - x) < r && Math.abs(my - y) < r) return "tl";
    if (Math.abs(mx - (x + w)) < r && Math.abs(my - y) < r) return "tr";
    if (Math.abs(mx - x) < r && Math.abs(my - (y + h)) < r) return "bl";
    if (Math.abs(mx - (x + w)) < r && Math.abs(my - (y + h)) < r) return "br";
    if (mx > x && mx < x + w && my > y && my < y + h) return "move";
    return null;
  };

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const handle = getHandle(mx, my);
    if (handle) {
      e.preventDefault();
      setDragging({ type: handle, startX: mx, startY: my, origCrop: { ...crop } });
    }
  }, [crop]);

  const onMouseMove = useCallback((e: React.MouseEvent) => {
    if (!dragging) return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const dx = mx - dragging.startX;
    const dy = my - dragging.startY;
    const { x, y, w, h } = dragging.origCrop;
    const minSize = 30;
    if (dragging.type === "move") {
      setCrop({
        x: clamp(x + dx, 0, imgSize.w - w),
        y: clamp(y + dy, 0, imgSize.h - h),
        w, h,
      });
    } else if (dragging.type === "tl") {
      const nx = clamp(x + dx, 0, x + w - minSize);
      const ny = clamp(y + dy, 0, y + h - minSize);
      setCrop({ x: nx, y: ny, w: x + w - nx, h: y + h - ny });
    } else if (dragging.type === "tr") {
      const ny = clamp(y + dy, 0, y + h - minSize);
      setCrop({ x, y: ny, w: clamp(w + dx, minSize, imgSize.w - x), h: y + h - ny });
    } else if (dragging.type === "bl") {
      const nx = clamp(x + dx, 0, x + w - minSize);
      setCrop({ x: nx, y, w: x + w - nx, h: clamp(h + dy, minSize, imgSize.h - y) });
    } else if (dragging.type === "br") {
      setCrop({ x, y, w: clamp(w + dx, minSize, imgSize.w - x), h: clamp(h + dy, minSize, imgSize.h - y) });
    }
  }, [dragging, imgSize]);

  const onMouseUp = useCallback(() => setDragging(null), []);

  const handleConfirm = () => {
    const img = imgRef.current;
    if (!img || !imgSize.w) return;
    const scaleX = img.naturalWidth / imgSize.w;
    const scaleY = img.naturalHeight / imgSize.h;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(crop.w * scaleX);
    canvas.height = Math.round(crop.h * scaleY);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, crop.x * scaleX, crop.y * scaleY, crop.w * scaleX, crop.h * scaleY, 0, 0, canvas.width, canvas.height);
    onConfirm(canvas.toDataURL("image/png"));
  };

  const { x, y, w, h } = crop;
  const handles = [
    { id: "tl", cx: x, cy: y },
    { id: "tr", cx: x + w, cy: y },
    { id: "bl", cx: x, cy: y + h },
    { id: "br", cx: x + w, cy: y + h },
  ];

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600">拖曳裁切框調整範圍，確認後送出</p>
      <div
        ref={containerRef}
        className="relative select-none overflow-hidden rounded-lg border border-gray-300 bg-gray-100"
        style={{ width: imgSize.w || "100%", maxWidth: "100%", height: imgSize.h || 200, cursor: dragging ? "grabbing" : "crosshair" }}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onMouseLeave={onMouseUp}
      >
        <img ref={imgRef} src={src} alt="截圖" style={{ width: imgSize.w, height: imgSize.h, display: "block", userSelect: "none", pointerEvents: "none" }} />
        {/* 暗色遮罩 */}
        <svg
          className="absolute inset-0 pointer-events-none"
          style={{ width: imgSize.w, height: imgSize.h }}
          viewBox={`0 0 ${imgSize.w} ${imgSize.h}`}
        >
          <defs>
            <mask id="crop-mask">
              <rect width={imgSize.w} height={imgSize.h} fill="white" />
              <rect x={x} y={y} width={w} height={h} fill="black" />
            </mask>
          </defs>
          <rect width={imgSize.w} height={imgSize.h} fill="rgba(0,0,0,0.45)" mask="url(#crop-mask)" />
          <rect x={x} y={y} width={w} height={h} fill="none" stroke="#f97316" strokeWidth={2} />
          {handles.map(hd => (
            <rect key={hd.id} x={hd.cx - 6} y={hd.cy - 6} width={12} height={12} fill="#f97316" rx={2} />
          ))}
        </svg>
      </div>
      <div className="flex gap-2">
        <Button className="flex-1 bg-orange-500 hover:bg-orange-600 text-white" onClick={handleConfirm}>
          確認裁切
        </Button>
        <Button variant="outline" className="flex-1" onClick={onCancel}>
          取消
        </Button>
      </div>
    </div>
  );
}

function secToDisplay(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function parseSRT(srtContent: string) {
  const blocks = srtContent.trim().replace(/\r\n/g, "\n").split(/\n\n+/);
  const entries: { startSec: number; endSec: number; text: string }[] = [];
  for (const block of blocks) {
    const lines = block.trim().split("\n");
    if (lines.length < 3) continue;
    const timeLine = lines[1];
    const match = timeLine.match(
      /(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/
    );
    if (!match) continue;
    const startSec = parseInt(match[1]) * 3600 + parseInt(match[2]) * 60 + parseInt(match[3]);
    const endSec = parseInt(match[5]) * 3600 + parseInt(match[6]) * 60 + parseInt(match[7]);
    const text = lines.slice(2).join(" ").trim();
    entries.push({ startSec, endSec, text });
  }
  return entries;
}

// ==================== 影片播放器元件 ====================
function UnitPlayer({ unitId, onBack }: { unitId: number; onBack: () => void }) {
  const { data: unit } = trpc.videoCourseStudent.getUnit.useQuery({ unitId });
  const saveProgress = trpc.videoCourseStudent.saveProgress.useMutation();
  const askQuestion = trpc.videoCourseStudent.askQuestion.useMutation();
  const uploadImageMutation = trpc.storage.uploadImage.useMutation();
  const saveQAMutation = trpc.videoCourseStudent.saveQA.useMutation();
  const { data: savedQAList, refetch: refetchSavedQA } = trpc.videoCourseStudent.listSavedQA.useQuery({ unitId }, { enabled: !!unitId });
  const deleteSavedQAMutation = trpc.videoCourseStudent.deleteSavedQA.useMutation();

  const [currentSec, setCurrentSec] = useState(0);
  const [showQuestion, setShowQuestion] = useState(false);
  const [questionMode, setQuestionMode] = useState<"text" | "screenshot">("text"); // 區分兩種模式
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [pastedImage, setPastedImage] = useState<{ dataUrl: string; file: File } | null>(null);
  const [croppingImage, setCroppingImage] = useState<string | null>(null); // 待裁切的原始圖
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [subtitleFontSize, setSubtitleFontSize] = useState(16); // px
  const [isSaved, setIsSaved] = useState(false); // 是否已收藏
  const [lastImageUrl, setLastImageUrl] = useState<string | undefined>(undefined); // 最後一次問題的截圖 URL
  const [lastQuestion, setLastQuestion] = useState(""); // 最後一次送出的問題文字
  const [showSavedQA, setShowSavedQA] = useState(false); // 收藏查詢面板
  // 左右分欄寬度比例 (知識點側欄 : 影片區)
  const [splitRatio, setSplitRatio] = useState<"3:7" | "1:1" | "7:3">("1:1");
  const playerRef = useRef<HTMLIFrameElement>(null);
  const rightPanelRef = useRef<HTMLDivElement>(null);
  const progressSaved = useRef(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // 自訂全螢幕（讓右側影片+字幕一起全螢幕）
  const toggleFullscreen = useCallback(() => {
    const el = rightPanelRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {});
    }
  }, []);

  // 監聽全螢幕變化
  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  // 解析字幕
  const subtitles = unit?.correctedSrt ? parseSRT(unit.correctedSrt) : [];
  const currentSubtitle = subtitles.find(s => currentSec >= s.startSec && currentSec <= s.endSec);

  // YouTube ID
  const ytId = unit?.videoUrl
    ? unit.videoUrl.match(/(?:youtu\.be\/|youtube\.com\/watch\?v=|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/)?.[1]
    : null;

  // 輪詢 YouTube 播放時間（每秒請求一次）
  useEffect(() => {
    if (!ytId) return;
    const sendPoll = () => {
      playerRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: "listening" }),
        "*"
      );
      playerRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: "command", func: "getPlayerState", args: [] }),
        "*"
      );
    };
    pollRef.current = setInterval(sendPoll, 1000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [ytId]);

  // 監聽 YouTube postMessage
  useEffect(() => {
    const handler = (event: MessageEvent) => {
      try {
        const data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        if (data.event === "infoDelivery" && data.info?.currentTime !== undefined) {
          setCurrentSec(Math.floor(data.info.currentTime));
        }
        if (data.event === "onStateChange" && data.info === 1) {
          // 播放中，啟動輪詢
        }
      } catch {}
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, []);

  // 跳轉到知識點時間
  const seekTo = useCallback((sec: number) => {
    playerRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: "command", func: "seekTo", args: [sec, true] }), "*"
    );
    playerRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: "command", func: "playVideo", args: [] }), "*"
    );
  }, []);

  // 暫停影片
  const pauseVideo = useCallback(() => {
    playerRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: "command", func: "pauseVideo", args: [] }), "*"
    );
  }, []);

  // 儲存進度（離開時）
  useEffect(() => {
    return () => {
      if (unit && currentSec > 0 && !progressSaved.current) {
        saveProgress.mutate({ unitId, lastPositionSec: currentSec });
      }
    };
  }, [unit, currentSec, unitId]);

  // 我有問題（純文字）
  const handleAskQuestion = () => {
    pauseVideo();
    setQuestionMode("text");
    setShowQuestion(true);
    setAnswer("");
    setPastedImage(null);
    setCroppingImage(null);
  };

  // 截圖發問
  const handleScreenshotQuestion = () => {
    pauseVideo();
    setQuestionMode("screenshot");
    setShowQuestion(true);
    setAnswer("");
    setPastedImage(null);
    setCroppingImage(null);
  };

  // 處理貼上截圖（Ctrl+V）—— 只在截圖模式下有效
  const handlePaste = useCallback((e: React.ClipboardEvent) => {
    if (questionMode !== "screenshot") return;
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (!file) continue;
        const reader = new FileReader();
        reader.onload = (ev) => {
          setCroppingImage(ev.target?.result as string); // 先進裁切模式
        };
        reader.readAsDataURL(file);
        e.preventDefault();
        break;
      }
    }
  }, [questionMode]);

  // 送出問題（含截圖）
  const submitQuestion = async () => {
    if (!question.trim() && !pastedImage) return;
    let imageUrl: string | undefined;

    if (pastedImage) {
      setIsUploadingImage(true);
      try {
        // 將 dataUrl 拆出 base64 部分上傳
        const base64Data = pastedImage.dataUrl.split(",")[1];
        const contentType = pastedImage.dataUrl.split(";")[0].replace("data:", "");
        const result = await uploadImageMutation.mutateAsync({
          filename: `screenshot-${Date.now()}.png`,
          contentType,
          base64Data,
        });
        imageUrl = result.url;
      } catch {
        // 若上傳失敗，直接用 dataUrl（部分 LLM 支援）
        imageUrl = pastedImage.dataUrl;
      } finally {
        setIsUploadingImage(false);
      }
    }

    const resp = await askQuestion.mutateAsync({
      unitId,
      currentSec,
      question: question.trim() || "請看這張截圖，幫我解釋圖中的內容",
      imageUrl,
    });
    setAnswer(resp.answer);
    setLastImageUrl(imageUrl);
    setLastQuestion(question.trim() || "請看這張截圖，幫我解釋圖中的內容");
    setQuestion("");
    setPastedImage(null);
  };

  if (!unit) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100dvh', background: '#030712', overflow: 'hidden' }}>
      {/* 頂部導覽 */}
      <div className="flex items-center gap-3 px-4 py-3 bg-gray-900 border-b border-gray-800">
        <Button variant="ghost" size="sm" className="text-gray-300 hover:text-white" onClick={onBack}>
          <ChevronLeft className="w-4 h-4 mr-1" /> 返回
        </Button>
        <h1 className="text-white font-semibold text-sm flex-1 truncate">{unit.title}</h1>
        {/* 左右分欄比例切換 */}
        <div className="flex items-center gap-1 shrink-0">
          <span className="text-gray-500 text-xs">版面</span>
          {(["3:7", "1:1", "7:3"] as const).map(r => (
            <button
              key={r}
              onClick={() => setSplitRatio(r)}
              title={r === "3:7" ? "知識點較寬" : r === "1:1" ? "均等" : "影片較寬"}
              className={`px-2 py-0.5 rounded text-xs font-mono transition-colors ${
                splitRatio === r
                  ? "bg-blue-500 text-white"
                  : "bg-gray-700 text-gray-300 hover:bg-gray-600"
              }`}
            >{r}</button>
          ))}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button
            size="sm"
            variant="outline"
            className="bg-gray-700 border-gray-600 text-gray-200 hover:bg-gray-600"
            onClick={() => { setShowSavedQA(true); refetchSavedQA(); }}
          >
            📑 我的收藏{savedQAList && savedQAList.length > 0 ? ` (${savedQAList.length})` : ''}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="bg-gray-700 border-gray-600 text-gray-200 hover:bg-gray-600"
            onClick={handleScreenshotQuestion}
          >
            <Camera className="w-4 h-4 mr-1" /> 截圖發問
          </Button>
          <Button
            size="sm"
            className="bg-orange-500 hover:bg-orange-600 text-white"
            onClick={handleAskQuestion}
          >
            <MessageCircleQuestion className="w-4 h-4 mr-1" /> 我有問題
          </Button>
        </div>
      </div>

      {/* 主體：左右分欄（左欄知識點獨立，右側影片+字幕垂直堆疊） */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'row',
          overflow: 'hidden'
        }}
      >

        {/* 左側知識點側欄（獨立捲動，不被右側影響） */}
        <div
          style={{
            flexShrink: 0,
            width: splitRatio === "3:7" ? "30%" : splitRatio === "1:1" ? "50%" : "70%",
            transition: 'width 0.2s ease',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            background: '#fff',
            borderRight: '1px solid #e5e7eb'
          }}
        >
          <div className="px-4 pt-4 pb-2 border-b border-gray-100" style={{ flexShrink: 0 }}>
            <h2 className="font-semibold text-gray-800 flex items-center gap-2 text-sm">
              <BookOpen className="w-4 h-4 text-blue-500" />
              知識點
              {unit.knowledgePoints?.length ? (
                <span className="ml-auto text-xs text-gray-400 font-normal">{unit.knowledgePoints.length} 個</span>
              ) : null}
            </h2>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '12px', paddingBottom: '24px' }}>
          {!unit.knowledgePoints?.length ? (
            <p className="text-gray-400 text-sm text-center py-6">尚未生成知識點</p>
          ) : (
            <div className="space-y-2">
              {(() => {
                // 只選出最接近當前時間的單一知識點作為播放中
                const kps = unit.knowledgePoints!;
                let activeIdx = -1;
                let minDist = Infinity;
                kps.forEach((kp, i) => {
                  if (currentSec >= kp.startSec && currentSec <= kp.endSec) {
                    const dist = Math.abs(currentSec - kp.startSec);
                    if (dist < minDist) { minDist = dist; activeIdx = i; }
                  }
                });
                // 若沒有包含當前時間的知識點，找最後一個 startSec <= currentSec 的
                if (activeIdx === -1) {
                  for (let i = kps.length - 1; i >= 0; i--) {
                    if (kps[i].startSec <= currentSec) { activeIdx = i; break; }
                  }
                }
                return kps.map((kp, idx) => {
                const isActive = idx === activeIdx;
                const isCompleted = unit.completedPointIds?.includes(kp.id);
                return (
                  <button
                    key={kp.id}
                    onClick={() => { seekTo(kp.startSec); setCurrentSec(kp.startSec); }}
                    className={`w-full text-left rounded-xl p-3 transition-all border ${
                      isActive
                        ? "bg-blue-50 border-blue-300 shadow-sm"
                        : "bg-gray-50 border-gray-200 hover:bg-gray-100"
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <div className={`flex items-center justify-center w-5 h-5 rounded-full text-xs font-bold shrink-0 mt-0.5 ${
                        isActive ? "bg-blue-500 text-white" : isCompleted ? "bg-green-500 text-white" : "bg-gray-200 text-gray-600"
                      }`}>
                        {isCompleted ? <CheckCircle2 className="w-3 h-3" /> : idx + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1">
                          <p className={`font-medium text-xs leading-snug ${isActive ? "text-blue-700" : "text-gray-800"}`}>
                            {kp.title}
                          </p>
                          {isActive && (
                            <Badge className="bg-blue-100 text-blue-700 border-blue-200 shrink-0 text-xs px-1 py-0 ml-auto">▶</Badge>
                          )}
                        </div>
                        {kp.summary && (
                          <p className="text-xs text-gray-500 mt-0.5 line-clamp-3 leading-relaxed">{kp.summary}</p>
                        )}
                        <div className="flex items-center gap-1 mt-1 text-xs text-gray-400">
                          <Clock className="w-3 h-3" />
                          <span>{secToDisplay(kp.startSec)} — {secToDisplay(kp.endSec)}</span>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              });
              })()}
            </div>
          )}
          </div>
        </div>

        {/* 右側：影片 + 字幕（垂直 flex，影片 flex-1，字幕固定 56px） */}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden'
          }}
        >

        {/* 影片播放器（占滿右側，字幕疊加在影片底部） */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            background: '#000',
            overflow: 'hidden',
            position: 'relative'
          }}
        >
          {ytId ? (
            <iframe
              ref={playerRef}
              src={`https://www.youtube.com/embed/${ytId}?enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}&start=${unit.lastPositionSec || 0}&widgetid=1&fs=0`}
              style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            />
          ) : (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Video className="w-12 h-12 text-gray-500" />
            </div>
          )}

          {/* 字幕疊加層（影片底部 YT 工具列上方） */}
          <div
            style={{
              position: 'absolute',
              bottom: '52px',   /* YT 底部工具列高度約 48-52px */
              left: 0,
              right: 0,
              background: 'rgba(0,0,0,0.72)',
              padding: '6px 48px 6px 16px',
              display: 'flex',
              alignItems: 'center',
              pointerEvents: 'none',
              zIndex: 10
            }}
          >
            <div
              style={{
                flex: 1,
                color: '#fff',
                textAlign: 'center',
                fontSize: `${subtitleFontSize}px`,
                lineHeight: 1.6,
                textShadow: '0 1px 3px rgba(0,0,0,0.9)',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-all'
              }}
            >
              {currentSubtitle?.text ?? ""}
            </div>
          </div>

          {/* 字幕大小調整按鈕（右下角，影片底部工具列上方） */}
          <div
            style={{
              position: 'absolute',
              bottom: '56px',
              right: '8px',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              zIndex: 11,
              pointerEvents: 'auto'
            }}
          >
            <button
              onClick={() => setSubtitleFontSize(s => Math.max(10, s - 2))}
              style={{ width: 22, height: 22, borderRadius: 4, background: 'rgba(55,65,81,0.85)', color: '#fff', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center', border: 'none', cursor: 'pointer' }}
            >－</button>
            <span style={{ color: '#d1d5db', fontSize: 11, width: 28, textAlign: 'center' }}>{subtitleFontSize}</span>
            <button
              onClick={() => setSubtitleFontSize(s => Math.min(32, s + 2))}
              style={{ width: 22, height: 22, borderRadius: 4, background: 'rgba(55,65,81,0.85)', color: '#fff', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center', border: 'none', cursor: 'pointer' }}
            >＋</button>
          </div>
        </div>

        </div>{/* 右側影片+字幕結束 */}

      </div>{/* 主體左右分欄結束 */}

      {/* 舊的知識點列表佔位（已移至左側欄，此處保留空 div 以維持 DOM 結構） */}
      <div className="hidden">
        <div className="p-4">
          <h2 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-blue-500" />
            知識點
          </h2>
          {!unit.knowledgePoints?.length ? (
            <p className="text-gray-400 text-sm text-center py-6">尚未生成知識點</p>
          ) : (
            <div className="space-y-2">
              {(() => {
                // 只選出最接近當前時間的單一知識點作為播放中
                const kps = unit.knowledgePoints!;
                let activeIdx = -1;
                let minDist = Infinity;
                kps.forEach((kp, i) => {
                  if (currentSec >= kp.startSec && currentSec <= kp.endSec) {
                    const dist = Math.abs(currentSec - kp.startSec);
                    if (dist < minDist) { minDist = dist; activeIdx = i; }
                  }
                });
                // 若沒有包含當前時間的知識點，找最後一個 startSec <= currentSec 的
                if (activeIdx === -1) {
                  for (let i = kps.length - 1; i >= 0; i--) {
                    if (kps[i].startSec <= currentSec) { activeIdx = i; break; }
                  }
                }
                return kps.map((kp, idx) => {
                const isActive = idx === activeIdx;
                const isCompleted = unit.completedPointIds?.includes(kp.id);
                return (
                  <button
                    key={kp.id}
                    onClick={() => { seekTo(kp.startSec); setCurrentSec(kp.startSec); }}
                    className={`w-full text-left rounded-xl p-3 transition-all border ${
                      isActive
                        ? "bg-blue-50 border-blue-300 shadow-sm"
                        : "bg-gray-50 border-gray-200 hover:bg-gray-100"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className={`flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold shrink-0 mt-0.5 ${
                        isActive ? "bg-blue-500 text-white" : isCompleted ? "bg-green-500 text-white" : "bg-gray-200 text-gray-600"
                      }`}>
                        {isCompleted ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={`font-medium text-sm ${isActive ? "text-blue-700" : "text-gray-800"}`}>
                          {kp.title}
                        </p>
                        {kp.summary && (
                          <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{kp.summary}</p>
                        )}
                        <div className="flex items-center gap-1 mt-1 text-xs text-gray-400">
                          <Clock className="w-3 h-3" />
                          <span>{secToDisplay(kp.startSec)} — {secToDisplay(kp.endSec)}</span>
                        </div>
                      </div>
                      {isActive && (
                        <Badge className="bg-blue-100 text-blue-700 border-blue-200 shrink-0 text-xs">播放中</Badge>
                      )}
                    </div>
                  </button>
                );
              });
              })()}
            </div>
          )}
        </div>
      </div>

      {/* 問答 Dialog */}
      <Dialog open={showQuestion} onOpenChange={(open) => { setShowQuestion(open); if (!open) { setAnswer(""); setPastedImage(null); setCroppingImage(null); } }}>
        <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto" onPaste={handlePaste}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageCircleQuestion className="w-5 h-5 text-orange-500" />
              {questionMode === "screenshot" ? "截圖發問" : "我有問題"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="bg-orange-50 rounded-lg p-3 text-sm text-orange-700">
              影片已暫停在 <strong>{secToDisplay(currentSec)}</strong>，AI 會根據這段內容回答你的問題。
              {questionMode === "screenshot" && !pastedImage && !croppingImage && (
                <span className="ml-2 text-orange-500 text-xs">截圖後按 Ctrl+V 貼上</span>
              )}
            </div>

            {/* 裁切模式 */}
            {croppingImage && (
              <ImageCropper
                src={croppingImage}
                onConfirm={(cropped) => {
                  const byteString = atob(cropped.split(",")[1]);
                  const ab = new ArrayBuffer(byteString.length);
                  const ia = new Uint8Array(ab);
                  for (let i = 0; i < byteString.length; i++) ia[i] = byteString.charCodeAt(i);
                  const file = new File([ab], `screenshot-${Date.now()}.png`, { type: "image/png" });
                  setPastedImage({ dataUrl: cropped, file });
                  setCroppingImage(null);
                }}
                onCancel={() => setCroppingImage(null)}
              />
            )}

            {/* 截圖預覽（裁切完成後）*/}
            {!croppingImage && pastedImage && (
              <div className="relative rounded-xl overflow-hidden border border-gray-200">
                <img src={pastedImage.dataUrl} alt="截圖" className="w-full max-h-48 object-contain bg-gray-50" />
                <button
                  onClick={() => setPastedImage(null)}
                  className="absolute top-2 right-2 bg-black/60 text-white rounded-full w-6 h-6 flex items-center justify-center hover:bg-black/80"
                >
                  <X className="w-3 h-3" />
                </button>
                <button
                  onClick={() => { setCroppingImage(pastedImage.dataUrl); setPastedImage(null); }}
                  className="absolute top-2 right-10 bg-orange-500/80 text-white rounded-full px-2 py-0.5 text-xs hover:bg-orange-600"
                >
                  重新裁切
                </button>
              </div>
            )}

            {/* 截圖模式：貼上提示 */}
            {questionMode === "screenshot" && !pastedImage && !croppingImage && !answer && (
              <div
                className="border-2 border-dashed border-orange-200 rounded-xl p-6 text-center text-gray-400 text-sm cursor-pointer hover:border-orange-400 hover:text-orange-500 transition-colors"
                onClick={() => toast.info("請截圖後按 Ctrl+V 貼上")}
              >
                <Camera className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p>截圖後按 <kbd className="bg-gray-100 border border-gray-300 rounded px-1 text-xs">Ctrl+V</kbd> 貼上</p>
                <p className="text-xs mt-1 text-gray-300">貼上後可用裁切框調整範圍</p>
              </div>
            )}

            {/* 問答區（非裁切模式時顯示）*/}
            {!croppingImage && (
              answer ? (
                <div className="bg-blue-50 rounded-xl p-4">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-sm font-medium text-blue-700">AI 回答：</p>
                    <button
                      onClick={async () => {
                        if (isSaved) return;
                        await saveQAMutation.mutateAsync({
                          unitId,
                          unitTitle: unit?.title ?? "",
                          videoTimeSec: currentSec,
                          questionText: lastQuestion || question || "問答記錄",
                          aiAnswer: answer,
                          screenshotUrl: lastImageUrl,
                        });
                        setIsSaved(true);
                        refetchSavedQA();
                        toast.success("已收藏此問答！");
                      }}
                      disabled={isSaved || saveQAMutation.isPending}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 4,
                        padding: '4px 10px', borderRadius: 6, fontSize: 12, cursor: isSaved ? 'default' : 'pointer',
                        background: isSaved ? '#d1fae5' : '#eff6ff',
                        color: isSaved ? '#065f46' : '#1d4ed8',
                        border: `1px solid ${isSaved ? '#6ee7b7' : '#93c5fd'}`,
                        fontWeight: 500
                      }}
                    >
                      {isSaved ? '★ 已收藏' : '☆ 收藏此問答'}
                    </button>
                  </div>
                  <div className="text-sm text-gray-800 leading-relaxed overflow-y-auto" style={{ maxHeight: "340px" }}>
                    <Streamdown>{answer}</Streamdown>
                  </div>
                </div>
              ) : (
                <div>
                  <Textarea
                    value={question}
                    onChange={e => setQuestion(e.target.value)}
                    placeholder={pastedImage ? "可補充說明（選填），或直接送出讓 AI 解釋截圖..." : "請輸入你的問題..."}
                    rows={3}
                    className="resize-none"
                    onKeyDown={e => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        submitQuestion();
                      }
                    }}
                  />
                  <Button
                    className="w-full mt-3"
                    onClick={submitQuestion}
                    disabled={(!question.trim() && !pastedImage) || askQuestion.isPending || isUploadingImage}
                  >
                    {askQuestion.isPending || isUploadingImage ? (
                      <><Loader2 className="w-4 h-4 animate-spin mr-2" /> {isUploadingImage ? "上傳截圖中..." : "AI 思考中..."}</>
                    ) : (
                      <><Send className="w-4 h-4 mr-2" /> 送出問題</>
                    )}
                  </Button>
                </div>
              )
            )}
            {!croppingImage && answer && (
              <Button variant="outline" className="w-full" onClick={() => { setAnswer(""); setPastedImage(null); setIsSaved(false); setLastImageUrl(undefined); setLastQuestion(""); }}>
                再問一個問題
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* 收藏問答 Dialog */}
      <Dialog open={showSavedQA} onOpenChange={setShowSavedQA}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              📑 收藏的問答
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {!savedQAList || savedQAList.length === 0 ? (
              <p className="text-center text-gray-400 py-8">還沒有收藏任何問答</p>
            ) : (
              savedQAList.map((item) => (
                <div key={item.id} className="border border-gray-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <button
                      onClick={() => {
                        setShowSavedQA(false);
                        seekTo(item.videoTimeSec);
                        setCurrentSec(item.videoTimeSec);
                        toast.success(`已跳轉到 ${secToDisplay(item.videoTimeSec)}`);
                      }}
                      className="text-xs text-orange-600 font-medium bg-orange-50 hover:bg-orange-100 px-2 py-0.5 rounded cursor-pointer transition-colors"
                      title="點擊跳轉到此時間點"
                    >
                      ▶ {secToDisplay(item.videoTimeSec)}
                    </button>
                    <button
                      onClick={async () => {
                        await deleteSavedQAMutation.mutateAsync({ id: item.id });
                        refetchSavedQA();
                        toast.success("已刪除收藏");
                      }}
                      className="text-xs text-red-400 hover:text-red-600"
                    >
                      刪除
                    </button>
                  </div>
                  <p className="text-sm font-medium text-gray-800">🙋 {item.questionText}</p>
                  <div className="text-sm text-gray-600 bg-blue-50 rounded-lg p-3 max-h-48 overflow-y-auto">
                    <Streamdown>{item.aiAnswer}</Streamdown>
                  </div>
                  <p className="text-xs text-gray-400">{new Date(item.createdAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}</p>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ==================== 課程詳情（單元列表）====================
function CourseDetail({
  courseId,
  onBack,
  onSelectUnit,
}: {
  courseId: number;
  onBack: () => void;
  onSelectUnit: (unitId: number) => void;
}) {
  const { data: course } = trpc.videoCourseStudent.getCourse.useQuery({ courseId });

  if (!course) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
      </div>
    );
  }

  return (
    <div className="p-4 max-w-2xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ChevronLeft className="w-4 h-4 mr-1" /> 返回
        </Button>
        <div>
          <h1 className="text-xl font-bold text-gray-900">{course.title}</h1>
          {course.description && <p className="text-gray-500 text-sm">{course.description}</p>}
        </div>
      </div>

      {!course.units?.length ? (
        <div className="text-center py-16 text-gray-400">
          <Video className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p>此課程尚未加入任何單元</p>
        </div>
      ) : (
        <div className="space-y-3">
          {course.units.map((unit, idx) => {
            const totalPoints = unit.knowledgePoints?.length ?? 0;
            const completedPoints = unit.completedPointIds?.length ?? 0;
            const progress = totalPoints > 0 ? Math.round((completedPoints / totalPoints) * 100) : 0;
            return (
              <button
                key={unit.id}
                onClick={() => onSelectUnit(unit.id)}
                className="w-full text-left bg-white rounded-xl border border-gray-200 p-4 hover:shadow-md transition-shadow"
              >
                <div className="flex items-start gap-3">
                  <div className="flex items-center justify-center w-8 h-8 rounded-full bg-blue-50 text-blue-600 font-bold text-sm shrink-0">
                    {idx + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-gray-900">{unit.title}</p>
                    {totalPoints > 0 && (
                      <div className="mt-2">
                        <div className="flex justify-between text-xs text-gray-500 mb-1">
                          <span>{completedPoints}/{totalPoints} 知識點</span>
                          <span>{progress}%</span>
                        </div>
                        <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-500 rounded-full transition-all"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                  <ChevronLeft className="w-4 h-4 text-gray-400 rotate-180 shrink-0 mt-1" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ==================== 課程列表 ====================
export default function VideoCourse() {
  const { data: courses, isLoading } = trpc.videoCourseStudent.listCourses.useQuery();
  const [view, setView] = useState<View>("courses");
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<number | null>(null);
  const [, navigate] = useLocation();

  if (view === "unit-player" && selectedUnitId) {
    return (
      <UnitPlayer
        unitId={selectedUnitId}
        onBack={() => { setView("course-detail"); }}
      />
    );
  }

  if (view === "course-detail" && selectedCourseId) {
    return (
      <CourseDetail
        courseId={selectedCourseId}
        onBack={() => setView("courses")}
        onSelectUnit={(unitId) => { setSelectedUnitId(unitId); setView("unit-player"); }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* 頂部導覽列 */}
      <div className="bg-white border-b border-gray-200 px-4 py-3 flex items-center gap-3">
        <Button variant="ghost" size="sm" className="text-gray-600 hover:text-gray-900" onClick={() => navigate('/smart-zone')}>
          <ChevronLeft className="w-4 h-4 mr-1" /> 智能專區
        </Button>
        <span className="text-gray-300">|</span>
        <span className="text-sm font-medium text-gray-700">智能函授</span>
      </div>
      <div className="p-4 max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold text-gray-900 mb-2">智能函授</h1>
      <p className="text-gray-500 text-sm mb-6">AI 輔助影音課程，邊看邊學</p>

      {isLoading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
        </div>
      ) : !courses?.length ? (
        <div className="text-center py-20 text-gray-400">
          <Video className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p>目前沒有可用的課程</p>
        </div>
      ) : (
        <div className="space-y-3">
          {courses.map((course) => (
            <button
              key={course.id}
              onClick={() => { setSelectedCourseId(course.id); setView("course-detail"); }}
              className="w-full text-left bg-white rounded-xl border border-gray-200 p-4 hover:shadow-md transition-shadow"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center shrink-0">
                  <Video className="w-5 h-5 text-blue-500" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900">{course.title}</p>
                  {course.description && <p className="text-sm text-gray-500 truncate">{course.description}</p>}
                  <p className="text-xs text-gray-400 mt-0.5">{course.unitCount ?? 0} 個單元</p>
                </div>
                <ChevronLeft className="w-4 h-4 text-gray-400 rotate-180 shrink-0" />
              </div>
            </button>
          ))}
        </div>
      )}
      </div>
    </div>
  );
}
