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
  ChevronRight,
  Play,
  Pause,
  MessageCircleQuestion,
  CheckCircle2,
  Clock,
  BookOpen,
  Video,
  Loader2,
  Send,
  X,
} from "lucide-react";
import { Streamdown } from "streamdown";

type View = "courses" | "course-detail" | "unit-player";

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

  const [currentSec, setCurrentSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showQuestion, setShowQuestion] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [activeKPId, setActiveKPId] = useState<number | null>(null);
  const playerRef = useRef<HTMLIFrameElement>(null);
  const progressSaved = useRef(false);

  // 解析字幕
  const subtitles = unit?.correctedSrt ? parseSRT(unit.correctedSrt) : [];
  const currentSubtitle = subtitles.find(s => currentSec >= s.startSec && currentSec <= s.endSec);

  // 當前活躍知識點
  const currentKP = unit?.knowledgePoints?.find(
    kp => currentSec >= kp.startSec && currentSec <= kp.endSec
  );

  // YouTube Player API
  const ytId = unit?.videoUrl
    ? unit.videoUrl.match(/(?:youtu\.be\/|youtube\.com\/watch\?v=|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/)?.[1]
    : null;

  // 監聽 YouTube postMessage 取得播放時間
  useEffect(() => {
    const handler = (event: MessageEvent) => {
      if (typeof event.data === "string") {
        try {
          const data = JSON.parse(event.data);
          if (data.event === "infoDelivery" && data.info?.currentTime !== undefined) {
            setCurrentSec(Math.floor(data.info.currentTime));
          }
          if (data.event === "onStateChange") {
            setIsPlaying(data.info === 1);
          }
        } catch {}
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, []);

  // 跳轉到知識點時間
  const seekTo = useCallback((sec: number) => {
    if (playerRef.current?.contentWindow) {
      playerRef.current.contentWindow.postMessage(
        JSON.stringify({ event: "command", func: "seekTo", args: [sec, true] }),
        "*"
      );
      playerRef.current.contentWindow.postMessage(
        JSON.stringify({ event: "command", func: "playVideo", args: [] }),
        "*"
      );
    }
  }, []);

  // 暫停影片
  const pauseVideo = useCallback(() => {
    if (playerRef.current?.contentWindow) {
      playerRef.current.contentWindow.postMessage(
        JSON.stringify({ event: "command", func: "pauseVideo", args: [] }),
        "*"
      );
    }
  }, []);

  // 儲存進度（離開時）
  useEffect(() => {
    return () => {
      if (unit && currentSec > 0 && !progressSaved.current) {
        saveProgress.mutate({ unitId, lastPositionSec: currentSec });
      }
    };
  }, [unit, currentSec, unitId]);

  // 我有問題
  const handleAskQuestion = () => {
    pauseVideo();
    setShowQuestion(true);
    setAnswer("");
  };

  const submitQuestion = async () => {
    if (!question.trim()) return;
    const resp = await askQuestion.mutateAsync({ unitId, currentSec, question });
    setAnswer(resp.answer);
    setQuestion("");
  };

  if (!unit) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen bg-gray-950">
      {/* 頂部導覽 */}
      <div className="flex items-center gap-3 px-4 py-3 bg-gray-900 border-b border-gray-800">
        <Button variant="ghost" size="sm" className="text-gray-300 hover:text-white" onClick={onBack}>
          <ChevronLeft className="w-4 h-4 mr-1" /> 返回
        </Button>
        <h1 className="text-white font-semibold text-sm flex-1 truncate">{unit.title}</h1>
        <Button
          size="sm"
          className="bg-orange-500 hover:bg-orange-600 text-white shrink-0"
          onClick={handleAskQuestion}
        >
          <MessageCircleQuestion className="w-4 h-4 mr-1" /> 我有問題
        </Button>
      </div>

      {/* 影片播放器 */}
      {ytId ? (
        <div className="relative bg-black" style={{ paddingBottom: "56.25%" }}>
          <iframe
            ref={playerRef}
            src={`https://www.youtube.com/embed/${ytId}?enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}&start=${unit.lastPositionSec || 0}`}
            className="absolute inset-0 w-full h-full"
            allowFullScreen
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          />
          {/* 字幕覆蓋層 */}
          {currentSubtitle && (
            <div className="absolute bottom-12 left-0 right-0 flex justify-center px-4 pointer-events-none">
              <div className="bg-black/80 text-white text-sm px-4 py-2 rounded-lg max-w-lg text-center leading-relaxed">
                {currentSubtitle.text}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-gray-800 flex items-center justify-center" style={{ paddingBottom: "56.25%", position: "relative" }}>
          <div className="absolute inset-0 flex items-center justify-center text-gray-500">
            <Video className="w-12 h-12" />
          </div>
        </div>
      )}

      {/* 知識點列表 */}
      <div className="flex-1 bg-white">
        <div className="p-4">
          <h2 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-blue-500" />
            知識點
          </h2>
          {!unit.knowledgePoints?.length ? (
            <p className="text-gray-400 text-sm text-center py-6">尚未生成知識點</p>
          ) : (
            <div className="space-y-2">
              {unit.knowledgePoints.map((kp, idx) => {
                const isActive = currentSec >= kp.startSec && currentSec <= kp.endSec;
                const isCompleted = unit.completedPointIds?.includes(kp.id);
                return (
                  <button
                    key={kp.id}
                    onClick={() => seekTo(kp.startSec)}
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
              })}
            </div>
          )}
        </div>
      </div>

      {/* 我有問題 Dialog */}
      <Dialog open={showQuestion} onOpenChange={(open) => { setShowQuestion(open); if (!open) setAnswer(""); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageCircleQuestion className="w-5 h-5 text-orange-500" />
              我有問題
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="bg-orange-50 rounded-lg p-3 text-sm text-orange-700">
              影片已暫停在 <strong>{secToDisplay(currentSec)}</strong>，AI 會根據這段內容回答你的問題。
            </div>
            {answer ? (
              <div className="bg-blue-50 rounded-xl p-4">
                <p className="text-sm font-medium text-blue-700 mb-2">AI 回答：</p>
                <div className="text-sm text-gray-800 leading-relaxed">
                  <Streamdown>{answer}</Streamdown>
                </div>
              </div>
            ) : (
              <div>
                <Textarea
                  value={question}
                  onChange={e => setQuestion(e.target.value)}
                  placeholder="請輸入你的問題..."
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
                  disabled={!question.trim() || askQuestion.isPending}
                >
                  {askQuestion.isPending ? (
                    <><Loader2 className="w-4 h-4 animate-spin mr-2" /> AI 思考中...</>
                  ) : (
                    <><Send className="w-4 h-4 mr-2" /> 送出問題</>
                  )}
                </Button>
              </div>
            )}
            {answer && (
              <Button variant="outline" className="w-full" onClick={() => setAnswer("")}>
                再問一個問題
              </Button>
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
                className="w-full text-left bg-white rounded-xl border border-gray-200 p-4 hover:shadow-sm transition-shadow"
              >
                <div className="flex items-start gap-3">
                  <div className="flex items-center justify-center w-10 h-10 rounded-full bg-blue-50 text-blue-600 font-bold shrink-0">
                    {idx + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-gray-900">{unit.title}</h3>
                    <div className="flex items-center gap-3 mt-1 text-sm text-gray-500">
                      {totalPoints > 0 && (
                        <span className="flex items-center gap-1">
                          <BookOpen className="w-3 h-3" /> {totalPoints} 個知識點
                        </span>
                      )}
                      {unit.lastPositionSec > 0 && (
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" /> 上次看到 {secToDisplay(unit.lastPositionSec)}
                        </span>
                      )}
                    </div>
                    {totalPoints > 0 && (
                      <div className="mt-2">
                        <div className="flex items-center justify-between text-xs text-gray-400 mb-1">
                          <span>學習進度</span>
                          <span>{completedPoints}/{totalPoints}</span>
                        </div>
                        <div className="w-full bg-gray-100 rounded-full h-1.5">
                          <div
                            className="bg-blue-500 h-1.5 rounded-full transition-all"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                  <ChevronRight className="w-5 h-5 text-gray-400 shrink-0 mt-2" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ==================== 主頁面（課程列表）====================
export default function VideoCourse() {
  const [view, setView] = useState<View>("courses");
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<number | null>(null);

  const { data: courses, isLoading } = trpc.videoCourseStudent.listCourses.useQuery();

  if (view === "unit-player" && selectedUnitId) {
    return (
      <UnitPlayer
        unitId={selectedUnitId}
        onBack={() => setView("course-detail")}
      />
    );
  }

  if (view === "course-detail" && selectedCourseId) {
    return (
      <CourseDetail
        courseId={selectedCourseId}
        onBack={() => setView("courses")}
        onSelectUnit={(unitId) => {
          setSelectedUnitId(unitId);
          setView("unit-player");
        }}
      />
    );
  }

  return (
    <div className="p-4 max-w-2xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">智能函授</h1>
        <p className="text-gray-500 text-sm mt-1">影音課程學習，AI 即時解答</p>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-40">
          <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
        </div>
      ) : !courses?.length ? (
        <div className="text-center py-20 text-gray-400">
          <Video className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p>目前沒有可用的課程</p>
        </div>
      ) : (
        <div className="space-y-4">
          {courses.map(course => (
            <button
              key={course.id}
              onClick={() => { setSelectedCourseId(course.id); setView("course-detail"); }}
              className="w-full text-left bg-white rounded-2xl border border-gray-200 p-5 hover:shadow-md transition-shadow"
            >
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center shrink-0">
                  <Video className="w-6 h-6 text-white" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="font-bold text-gray-900 text-lg">{course.title}</h3>
                  {course.description && (
                    <p className="text-gray-500 text-sm mt-1 line-clamp-2">{course.description}</p>
                  )}
                </div>
                <ChevronRight className="w-5 h-5 text-gray-400 shrink-0 mt-1" />
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
