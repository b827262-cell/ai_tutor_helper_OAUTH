import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import DashboardLayout from "@/components/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  GraduationCap,
  Lock,
  PlayCircle,
  RotateCcw,
  XCircle,
} from "lucide-react";

interface QaItem {
  question: string;
  answer: string;
}

interface KnowledgePoint {
  title: string;
  startTime: string;
  summary: string;
  qa: QaItem[];
}

interface SrtClassroomPayload {
  filename: string;
  startTime: string;
  knowledge: KnowledgePoint[];
  subject?: string;
  examType?: string;
}

interface ClassroomSegment {
  title: string;
  startTime: string;
  teacherScript: string;
  keyPoint: string;
  question: string;
  choices: Array<{ id: string; text: string; isCorrect: boolean }>;
  wrongFeedback: string;
}

type AnswerState = "idle" | "correct" | "wrong";

const STORAGE_KEYS = [
  "srt_interactive_classroom_preview",
  "srt_interactive_classroom_latest",
];

const fallbackChoices = [
  "課程開場與學習準備",
  "介紹工具書與學習資源",
  "說明考試作答或解題方法",
  "進入具體法概念或制度說明",
];

function compactText(text: string, maxLength = 220) {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength)}...`;
}

function classifyTeachingIntent(text: string, title: string) {
  const source = `${title} ${text}`;
  if (/工具書|書籍|推薦|吳庚|翁岳生|參考書|教科書/.test(source)) {
    return {
      label: "介紹行政法工具書與推薦讀物",
      script:
        "這一段老師是在幫同學建立行政法的學習準備。重點不是要你立刻背內容，而是先知道可以參考哪些工具書、哪些學者或教材，之後遇到概念卡住時才知道回頭查哪裡。",
      feedback: "這裡的核心不是法條解釋，而是學習資源與準備方式。",
    };
  }
  if (/第一堂|第一頁|課程|準備|開始|上課|進行中|翻開/.test(source)) {
    return {
      label: "課程開場與學習準備",
      script:
        "這一段屬於課程開場。老師先帶同學進入課程，提醒上課使用的頁面、講義或準備事項。這種段落的功能，是讓學生知道接下來課程要怎麼進行。",
      feedback: "這段主要是在建立課程情境與準備方向，還不是正式進入某個行政法制度。",
    };
  }
  if (/考試|題目|選項|申論|解題|作答|分數/.test(source)) {
    return {
      label: "說明考試作答或解題方法",
      script:
        "這一段老師把焦點放在考試或解題。你要抓的是老師如何拆題、如何判斷重點，而不是只記住表面的句子。",
      feedback: "先想想老師是不是在教你怎麼面對題目與作答。",
    };
  }
  if (/法條|行政法|處分|訴願|程序|裁量|違法|原則/.test(source)) {
    return {
      label: "進入具體法概念或制度說明",
      script:
        "這一段開始靠近行政法的實質概念。讀的時候要留意老師如何定義概念、區分要件，以及它在考試中可能怎麼被問。",
      feedback: "這段不是單純課程提醒，而是在建立行政法概念。",
    };
  }
  return {
    label: "建立本段核心觀念",
    script:
      "這一段老師正在鋪陳一個學習重點。先抓住老師反覆提到的詞，再判斷它是課程安排、教材提醒、考試方法，還是正式概念說明。",
    feedback: "先回到老師反覆提到的關鍵詞，判斷這段在整堂課中的功能。",
  };
}

function buildConceptChoices(correct: string) {
  return [correct, ...fallbackChoices.filter(choice => choice !== correct)]
    .slice(0, 4)
    .map((text, choiceIndex) => ({
      id: String.fromCharCode(65 + choiceIndex),
      text,
      isCorrect: choiceIndex === 0,
    }))
    .sort((a, b) => a.text.localeCompare(b.text, "zh-Hant"));
}

function loadPayload(): SrtClassroomPayload | null {
  try {
    const raw = STORAGE_KEYS
      .map(key => localStorage.getItem(key) || sessionStorage.getItem(key))
      .find(Boolean);
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    const payload = Array.isArray(parsed)
      ? parsed[0]
      : Array.isArray(parsed?.results)
        ? parsed.results[0]
        : parsed;

    if (!payload || !Array.isArray(payload.knowledge) || payload.knowledge.length === 0) return null;
    return payload as SrtClassroomPayload;
  } catch {
    return null;
  }
}

function buildScript(point: KnowledgePoint, subject?: string) {
  const raw = point.summary || point.qa[0]?.answer || point.title;
  const intent = classifyTeachingIntent(raw, point.title);
  const subjectPrefix = subject ? `在「${subject}」這門課裡，` : "";

  return [
    `${subjectPrefix}${intent.script}`,
    `如果用一句話整理，本段重點是：「${intent.label}」。`,
    "先不要急著背句子，重點是抓出老師這裡想建立的概念，等一下用一題小檢核確認你有跟上。",
  ].join("\n\n");
}

function buildQuestion(point: KnowledgePoint) {
  return `這一段在整堂課中的主要作用是什麼？`;
}

function buildSegments(payload: SrtClassroomPayload): ClassroomSegment[] {
  return payload.knowledge.map((point, index) => {
    const raw = point.summary || point.qa[0]?.answer || point.title;
    const intent = classifyTeachingIntent(raw, point.title);

    return {
      title: point.title || `第 ${index + 1} 段`,
      startTime: point.startTime || "00:00:00",
      teacherScript: buildScript(point, payload.subject),
      keyPoint: intent.label,
      question: buildQuestion(point),
      choices: buildConceptChoices(intent.label),
      wrongFeedback: intent.feedback,
    };
  });
}

export default function SrtInteractiveClassroom() {
  const [, navigate] = useLocation();
  const featureQuery = trpc.featureToggles.getAll.useQuery(undefined, {
    refetchOnWindowFocus: false,
    staleTime: 30000,
  });

  const [payload, setPayload] = useState<SrtClassroomPayload | null>(() => loadPayload());
  const [activeIndex, setActiveIndex] = useState(0);
  const [unlockedIndex, setUnlockedIndex] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [answerState, setAnswerState] = useState<AnswerState>("idle");

  const enabled = featureQuery.data?.toggles?.smart_classroom ?? true;
  const segments = useMemo(() => (payload ? buildSegments(payload) : []), [payload]);
  const current = segments[activeIndex];
  const progress = segments.length
    ? Math.min(100, Math.round(((unlockedIndex + 1) / segments.length) * 100))
    : 0;

  const reloadPayload = () => {
    const nextPayload = loadPayload();
    setPayload(nextPayload);
    setActiveIndex(0);
    setUnlockedIndex(0);
    setSelectedChoice(null);
    setAnswerState("idle");
  };

  useEffect(() => {
    const handleFocus = () => {
      if (!payload) reloadPayload();
    };
    window.addEventListener("focus", handleFocus);
    return () => window.removeEventListener("focus", handleFocus);
  }, [payload]);

  const resetAnswer = (nextIndex: number) => {
    setActiveIndex(nextIndex);
    setSelectedChoice(null);
    setAnswerState("idle");
  };

  const submitChoice = (choiceId: string) => {
    const choice = current?.choices.find(item => item.id === choiceId);
    setSelectedChoice(choiceId);
    if (choice?.isCorrect) {
      setAnswerState("correct");
      setUnlockedIndex(prev => Math.max(prev, activeIndex + 1));
    } else {
      setAnswerState("wrong");
    }
  };

  if (!enabled) {
    return (
      <DashboardLayout>
        <div className="max-w-3xl mx-auto py-16 px-4">
          <Card>
            <CardContent className="py-10 text-center space-y-4">
              <Lock className="w-10 h-10 mx-auto text-muted-foreground" />
              <h1 className="text-xl font-semibold">智能課堂功能尚未開放</h1>
              <p className="text-sm text-muted-foreground">請到後台功能開關啟用「智能課堂」後再使用。</p>
              <Button variant="outline" onClick={() => navigate("/admin/srt-analyzer")}>回到 SRT 分析</Button>
            </CardContent>
          </Card>
        </div>
      </DashboardLayout>
    );
  }

  if (!payload || !current) {
    return (
      <DashboardLayout>
        <div className="max-w-3xl mx-auto py-16 px-4">
          <Card>
            <CardContent className="py-10 text-center space-y-4">
              <FileText className="w-10 h-10 mx-auto text-muted-foreground" />
              <h1 className="text-xl font-semibold">尚未載入 SRT 課堂資料</h1>
              <p className="text-sm text-muted-foreground">請先在 SRT 批次分析頁完成分析，再按「試看互動智能課堂」。</p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="outline" onClick={reloadPayload}>重新讀取分析結果</Button>
                <Button onClick={() => navigate("/admin/srt-analyzer")}>前往 SRT 批次分析</Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="max-w-6xl mx-auto py-6 px-4 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Badge variant="secondary" className="gap-1">
                <GraduationCap className="w-3 h-3" />
                智能課堂腳本試作
              </Badge>
              {payload.subject && <Badge variant="outline">{payload.subject}</Badge>}
              {payload.examType && <Badge variant="outline">{payload.examType}</Badge>}
            </div>
            <h1 className="text-2xl font-bold">{payload.filename}</h1>
            <p className="text-sm text-muted-foreground mt-1">
              老師講一段，學生用按鈕作答；答對後解鎖下一段，答錯會先補講。
            </p>
          </div>
          <Button variant="outline" onClick={() => navigate("/admin/srt-analyzer")}>回 SRT 分析</Button>
        </div>

        <Card>
          <CardContent className="py-4">
            <div className="flex items-center justify-between text-sm mb-2">
              <span>課程進度：第 {activeIndex + 1} / {segments.length} 段</span>
              <span className="text-muted-foreground">已解鎖 {Math.min(unlockedIndex + 1, segments.length)} 段</span>
            </div>
            <Progress value={progress} className="h-2" />
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-5">
          <Card className="h-fit">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">課堂段落</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {segments.map((item, index) => {
                const locked = index > unlockedIndex;
                const active = index === activeIndex;
                return (
                  <button
                    key={`${item.startTime}-${index}`}
                    disabled={locked}
                    onClick={() => resetAnswer(index)}
                    className={`w-full text-left rounded-md border px-3 py-2 text-sm transition ${
                      active ? "border-primary bg-primary/10" : "hover:bg-muted"
                    } ${locked ? "opacity-45 cursor-not-allowed" : ""}`}
                  >
                    <div className="flex items-center gap-2">
                      {locked ? <Lock className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                      <span className="font-mono text-xs">{item.startTime}</span>
                    </div>
                    <div className="font-medium mt-1 line-clamp-2">{item.title}</div>
                  </button>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <Badge variant="outline" className="font-mono mb-2">{current.startTime}</Badge>
                  <CardTitle>{current.title}</CardTitle>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-1"
                  onClick={() => resetAnswer(activeIndex)}
                >
                  <RotateCcw className="w-4 h-4" />
                  重答
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              <section className="rounded-md border bg-muted/20 p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
                  <PlayCircle className="w-4 h-4" />
                  老師講稿
                </div>
                <p className="text-base leading-8 whitespace-pre-line">{current.teacherScript}</p>
              </section>

              <section className="rounded-md border p-4 space-y-2">
                <h2 className="text-sm font-semibold text-muted-foreground">本段重點</h2>
                <p className="text-base leading-7">{current.keyPoint}</p>
              </section>

              <section className="space-y-3">
                <h2 className="text-sm font-semibold text-muted-foreground">互動檢核</h2>
                <p className="font-medium">{current.question}</p>
                <div className="grid gap-2">
                  {current.choices.map(choice => {
                    const selected = selectedChoice === choice.id;
                    const showCorrect = answerState !== "idle" && choice.isCorrect;
                    const showWrong = selected && answerState === "wrong";
                    return (
                      <Button
                        key={choice.id}
                        variant={showCorrect ? "default" : selected ? "secondary" : "outline"}
                        className={`justify-start h-auto min-h-12 whitespace-normal text-left ${
                          showWrong ? "border-red-300 bg-red-50 text-red-700 hover:bg-red-50" : ""
                        }`}
                        onClick={() => submitChoice(choice.id)}
                      >
                        <span className="mr-2 font-mono">{choice.id}.</span>
                        <span>{choice.text}</span>
                      </Button>
                    );
                  })}
                </div>

                {answerState === "correct" && (
                  <div className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800 flex gap-2">
                    <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
                    <div>答對了。你已經抓到這段的核心，可以進入下一段。</div>
                  </div>
                )}
                {answerState === "wrong" && (
                  <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800 flex gap-2">
                    <XCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <div>{current.wrongFeedback}</div>
                  </div>
                )}
              </section>

              <div className="flex items-center justify-between border-t pt-4">
                <Button
                  variant="outline"
                  disabled={activeIndex === 0}
                  onClick={() => resetAnswer(Math.max(0, activeIndex - 1))}
                  className="gap-1"
                >
                  <ChevronLeft className="w-4 h-4" />
                  上一段
                </Button>
                <Button
                  disabled={answerState !== "correct" || activeIndex >= segments.length - 1}
                  onClick={() => resetAnswer(activeIndex + 1)}
                  className="gap-1"
                >
                  下一段
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </DashboardLayout>
  );
}
