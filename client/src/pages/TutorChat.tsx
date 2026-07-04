import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { flushSync } from 'react-dom';
import { useParams, useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ArrowLeft, ArrowRight, Loader2, BookOpen, FileText,
  Camera, X, PanelLeftOpen, PanelLeftClose,
  Search, ChevronRight, MessageSquare, Scan, BookMarked,
  ChevronDown, ChevronUp,
  NotebookPen, Highlighter, AlertTriangle,
  GraduationCap, PlayCircle, Lock, Unlock, ChevronLeft,
  Video, Brain, Upload, ZoomIn, ZoomOut, Zap, ShoppingCart, Undo2, Hand, PenLine,
  HelpCircle, MessageCircleQuestion, Bell, Circle, StickyNote, MousePointer2,
  ClipboardList, ListChecks, Calendar, Bot, ImagePlus, Clipboard, Send, Eraser,
} from "lucide-react";
import { Streamdown } from "streamdown";
import { useIsTouchDevice } from "@/hooks/useMobile";
import { HandoutCover } from "@/components/HandoutCover";
import { toast } from "sonner";
const ImageEditorModal = React.lazy(() => import("@/components/ImageEditorModal"));
const CalendarTab = React.lazy(() => import("@/pages/CalendarTab").then(m => ({ default: m.CalendarTab })));
const SmartSolveTab = React.lazy(() => import("@/components/SmartSolveTab").then(m => ({ default: m.SmartSolveTab })));
import { useFloatingNotepad } from "@/contexts/FloatingNotepadContext";
import { cleanMarkdown } from "../../../shared/cleanMarkdown";
import { AIClassroomTab, LectureCourseTab } from "./AIClassroomTab";
import { DrawingNotesTab } from "./DrawingNotesTab";
import type { Source, Message } from "./TutorChatTypes";
import { ExpandableSourceCard, QuizCardGroup, QuizCard, SourceBadge, MessageBubble, OcrConfirmDialog, HistorySidebar, LessonPointsTab, PracticeTab } from "./TutorChatHelpers";
const ChaptersTab = React.lazy(() => import("./ChaptersTab").then(m => ({ default: m.ChaptersTab })));
const MyQuestionBankTab = React.lazy(() => import("./MyQuestionBankTab").then(m => ({ default: m.MyQuestionBankTab })));

const BOOK_ACCESS_STUDENT_CODE_KEY = "ibrain.bookAccessStudentCode";

function CreditsDisplay() {
  const { user } = useAuth();
  const creditsQuery = trpc.credits.getBalance.useQuery(undefined, {
    enabled: !!user,
    staleTime: 30_000,
  });
  const balance = creditsQuery.data?.balance ?? 0;
  return (
    <div className="flex items-center gap-1.5 flex-shrink-0 bg-primary/10 text-primary rounded-full px-3 py-1">
      <Zap className="w-3.5 h-3.5" />
      <span className="text-sm font-semibold">{balance}</span>
    </div>
  );
}

// ─── 主元件 ─────────────────────────────────────────────────────────────────────────────────
export default function TutorChat() {
  const { bookId } = useParams<{ bookId: string }>();
  const [, navigate] = useLocation();
  const { user, loading: authLoading } = useAuth();
  // 判斷是否從講義專區進入
  const fromHandouts = new URLSearchParams(window.location.search).get('from') === 'handouts';
  const isTouchDevice = useIsTouchDevice(); // 偵測觸控裝置（iPad/平板）
  const { openNotepad, isOpen: isNotepadOpen, payload: notepadPayload } = useFloatingNotepad();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sessionId, setSessionId] = useState<number | undefined>();
  const [isAsking, setIsAsking] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  // 圖片相關
  const [pendingImages, setPendingImages] = useState<string[]>([]);
  const [editingImageSrc, setEditingImageSrc] = useState<string | null>(null);
  const [editingImageIndex, setEditingImageIndex] = useState<number>(-1);
  // OCR 確認
  const [ocrPendingImage, setOcrPendingImage] = useState<string | null>(null);
  // 側欄
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Tab
  const [activeTab, setActiveTab] = useState<"chat" | "practice" | "solve" | "chapters" | "lessonpoints" | "classroom" | "lecture" | "calendar" | "drawing_notes" | "my_question_bank">(() => {
    const tabParam = new URLSearchParams(window.location.search).get('tab');
    const validTabs = ["chat","practice","solve","chapters","lessonpoints","classroom","lecture","calendar","drawing_notes","my_question_bank"];
    if (tabParam && validTabs.includes(tabParam)) return tabParam as any;
    return "chapters"; // 預設直接開啟智能書本，避免閃現 chat 頁
  });
  const activeTabRef = useRef(activeTab);
  // 從 ChaptersTab 切換到 solve tab 時，傳遞的 sessionId 和 solveBookId
  const [solveTabSessionId, setSolveTabSessionId] = useState<number | null>(null);
  const [solveTabSolveBookId, setSolveTabSolveBookId] = useState<number | null>(null);
  const [solveTabKey, setSolveTabKey] = useState(0); // 每次切換到 solve tab 時遞增，強制重新掛載 SmartSolveTab
  const [solveTabQuestionId, setSolveTabQuestionId] = useState<number | null>(null);
  useEffect(() => { activeTabRef.current = activeTab; }, [activeTab]);
  // 函授跳轉（從舊筆記點擊時間點，切換到影音分頁並定位）
  const [lectureJumpTo, setLectureJumpTo] = useState<{ unitId: number; timeSec: number } | null>(null);
  // 題庫跳轉（從「這頁有考題嗎？」按鈕觸發）
  const [jumpToSessionId, setJumpToSessionId] = useState<number | null>(null);
  const [jumpToSolveBookId, setJumpToSolveBookId] = useState<number | null>(null);
  // 智能書本跳頁（從手寫筆記點擊「書本」按鈕時使用，或從 URL ?page= 參數）
  const [chaptersJumpPage, setChaptersJumpPage] = useState<number | null>(() => {
    const p = new URLSearchParams(window.location.search).get('page');
    return p ? parseInt(p) : null;
  });
  // 函授手寫筆記畫板開關
  const [lectureDrawingOpen, setLectureDrawingOpen] = useState(false);
  // 函授手寫筆記 PDF 截圖背景
  const [lectureDrawingBgImage, setLectureDrawingBgImage] = useState<string | undefined>(undefined);
  // 函授手寫筆記對應的 PDF 頁碼（0 = 未指定）
  const [lectureDrawingPdfPage, setLectureDrawingPdfPage] = useState<number>(0);
  // 函授手寫筆記儲存 mutation
  const lectureDrawingSaveMutation = trpc.pdfImageNotes.save.useMutation({
    onSuccess: () => {
      toast.success('\u624b\u5beb\u7b46\u8a18\u5df2\u5132\u5b58');
      utils.pdfImageNotes.listByBook.invalidate();
      utils.pdfImageNotes.listAll.invalidate();
    },
    onError: (e) => { toast.error('\u5132\u5b58\u5931\u6557\uff1a' + e.message); },
  });
  // 字體大小（14~22px，預設16，從 localStorage 讀取）
  const [chatFontSize, setChatFontSize] = useState<number>(() => {
    const saved = localStorage.getItem("tutorChatFontSize");
    return saved ? Math.min(18, Math.max(14, parseInt(saved))) : 16;
  });
  const handleFontSizeChange = (delta: number) => {
    setChatFontSize(prev => {
      const next = Math.min(18, Math.max(14, prev + delta));
      localStorage.setItem("tutorChatFontSize", String(next));
      return next;
    });
  };
  // 章節限制提問
  const [selectedChapterId, setSelectedChapterId] = useState<number | undefined>(undefined);
  const [selectedChapterTitle, setSelectedChapterTitle] = useState<string | undefined>(undefined);
  // 簡答 / 詳解模式切換
  const [answerMode, setAnswerMode] = useState<"brief" | "detail">("brief");
  // 章節瀏覽分割畫面的 AI 對話紀錄（提升到父層，切換 Tab 不清空）
  const [chapterChatMessages, setChapterChatMessages] = useState<Message[]>([]);
  const [chapterSessionId, setChapterSessionId] = useState<number | undefined>();

  const bookIdNum = parseInt(bookId ?? "0");
  const chatUrlParams = new URLSearchParams(window.location.search);
  const multiBookIds = useMemo(() => {
    const ids = (chatUrlParams.get("multiIds") ?? "")
      .split(",")
      .map((id) => parseInt(id.trim()))
      .filter((id) => Number.isFinite(id) && id > 0);
    return Array.from(new Set([bookIdNum, ...ids].filter((id) => id > 0)));
  }, [bookIdNum, window.location.search]);
  const [selectedTutorBookId, setSelectedTutorBookId] = useState<number>(bookIdNum);
  const [scopePageInput, setScopePageInput] = useState("");
  const activeTutorBookId = selectedTutorBookId || bookIdNum;
  const scopedPage = scopePageInput.trim() ? parseInt(scopePageInput.trim()) : undefined;

  useEffect(() => {
    if (bookIdNum && !selectedTutorBookId) setSelectedTutorBookId(bookIdNum);
  }, [bookIdNum, selectedTutorBookId]);

  // TutorChat Tab 開關
  const { data: tutorTabToggles } = trpc.featureToggles.getTutorTabToggles.useQuery(
    { bookId: activeTutorBookId || undefined },
    { enabled: !!activeTutorBookId, staleTime: 0, refetchOnMount: 'always' }
  );
  const isTabVisible = (key: string): boolean => tutorTabToggles?.toggles?.[key] ?? true;
  // 當開關載入後，若目前 activeTab 已被隱藏，自動切換到第一個可見的 Tab
  const ALL_TAB_KEYS = ["chat","classroom","lessonpoints","chapters","lecture","practice","solve","drawing_notes","calendar","my_question_bank"] as const;
  useEffect(() => {
    if (!tutorTabToggles) return;
    if (!isTabVisible(activeTab)) {
      const firstVisible = ALL_TAB_KEYS.find(k => tutorTabToggles?.toggles?.[k] ?? true);
      if (firstVisible) setActiveTab(firstVisible);
    }
  }, [tutorTabToggles]);


  // 從 URL 讀取類科名稱、老師名稱和類科 ID
  const urlParams = new URLSearchParams(window.location.search);
  const subjectName = urlParams.get("subjectName") ?? "";
  const teacherLabel = urlParams.get("label") ?? "";
  const subjectIdFromUrl = urlParams.get("subjectId") ? parseInt(urlParams.get("subjectId")!) : undefined;
  // 顯示標題：「類科 · 老師」或退回書本標題
  const displayTitle = subjectName
    ? (teacherLabel ? `${subjectName} · ${teacherLabel}` : subjectName)
    : null;

  const { data: book, isLoading: bookLoading } = trpc.tutorPublic.getBookDetail.useQuery(
    { bookId: activeTutorBookId },
    { enabled: !!activeTutorBookId && !!user, retry: false }
  );
  const { data: teacherBooks = [] } = trpc.tutorPublic.getBooksByIds.useQuery(
    { bookIds: multiBookIds },
    { enabled: !!user && multiBookIds.length > 1, retry: false }
  );
  const availableTutorBooks = teacherBooks.length > 0 ? teacherBooks : (book ? [book] : []);
  const { data: scopeChapters = [] } = trpc.tutorChat.getChapters.useQuery(
    { bookId: activeTutorBookId },
    { enabled: !!user && !!activeTutorBookId && activeTab === "chat", retry: false }
  );

  const utils = trpc.useUtils();

  useEffect(() => {
    if (!bookIdNum) return;
    let cancelled = false;
    utils.bookAccess.getStatus.fetch({
      bookId: bookIdNum,
      studentCode: localStorage.getItem(BOOK_ACCESS_STUDENT_CODE_KEY) || undefined,
    }).then((status) => {
      if (cancelled || status.allowed) return;
      toast.error(
        status.blockedReason === "student_code"
          ? "此教材限班內學員閱讀，請先回首頁輸入學員編號"
          : "目前無法閱讀此教材"
      );
      navigate("/");
    }).catch(() => {
      if (!cancelled) {
        toast.error("目前無法確認閱讀權限，請稍後再試");
        navigate("/");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [bookIdNum]);

  const askMutation = trpc.tutorChat.ask.useMutation({
    onSuccess: (data) => {
      setSessionId(data.sessionId);
      setMessages((prev) => [...prev, {
        role: "assistant",
        content: data.answer,
        sources: data.sources,
        createdAt: Date.now(),
        followUpQuestions: (data as any).followUpQuestions ?? [],
      }]);
      setIsAsking(false);
      utils.tutorChat.getSessions.invalidate();
    },
    onError: (error) => {
      toast.error("提問失敗：" + error.message);
      setIsAsking(false);
    },
  });

  // Streaming 提問：SSE 收集完整回答後一次呼現示（不邊生成邊跳動）
  const handleStreamAsk = async (q: string, images: string[], mode: "brief" | "detail" = "detail") => {
    const history = messages.filter((m) => m.content !== "__loading__").slice(-6).map((m) => ({ role: m.role, content: m.content }));
    const pageScope = scopedPage && Number.isFinite(scopedPage) && scopedPage > 0 ? scopedPage : undefined;
    const activeBookTitle = availableTutorBooks.find((b: any) => b.id === activeTutorBookId)?.title ?? book?.title;
    const scopePrompt = [
      activeBookTitle ? `請優先根據《${activeBookTitle}》回答。` : "",
      selectedChapterTitle ? `回答範圍限制在「${selectedChapterTitle}」。` : "",
      pageScope ? `回答範圍限制在第 ${pageScope} 頁附近。` : "",
    ].filter(Boolean).join("\n");
    const scopedQuestion = scopePrompt ? `${scopePrompt}\n\n學生問題：${q}` : q;

    try {
      const resp = await fetch("/api/stream/tutor-chat", {
        method: "POST",
        credentials: "include", // Ensure cookies are sent in production
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookId: activeTutorBookId,
          question: scopedQuestion,
          sessionId,
          subjectId: subjectIdFromUrl,
          imageUrls: images.length > 0 ? images : undefined,
          history,
          chapterId: selectedChapterId,
          currentPage: pageScope,
          isFollowUp: false,
          answerMode: mode,
        }),
      });

      if (!resp.ok || !resp.body) {
        throw new Error("伺服器錯誤");
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let fullText = "";
      let streamSources: any[] = [];
      let newSessionId: number | undefined;

      // 收集完整回答，不即時更新畫面
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const parsed = JSON.parse(line.slice(6));
            if (parsed.error) {
              toast.error("提問失敗：" + parsed.error);
              setIsAsking(false);
              return;
            }
            if (parsed.type === "session") {
              newSessionId = parsed.sessionId;
              setSessionId(parsed.sessionId);
            } else if (parsed.type === "sources") {
              streamSources = parsed.sources;
            } else if (parsed.type === "chunk") {
              fullText += parsed.text;
            } else if (parsed.type === "done") {
              // 全部收完後一次呼現示
              // 若是 detail 模式的回答，標記 isDetailDone=true 讓「詳細解析」按鈕不再出現
              setMessages((prev) => [...prev, {
                role: "assistant",
                content: fullText,
                sources: streamSources,
                createdAt: Date.now(),
                isStreaming: false,
                followUpQuestions: parsed.followUpQuestions ?? [],
                isDetailDone: mode === "detail",
              }]);
              utils.tutorChat.getSessions.invalidate();
            }
          } catch { /* 解析失敗跳過 */ }
        }
      }
    } catch (err: any) {
      toast.error("提問失敗：" + (err?.message || "未知錯誤"));
    } finally {
      setIsAsking(false);
    }
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // 貼上圖片（Ctrl+V）
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      // 只有在「智能問答」 Tab（chat）才觸發截圖編輯器
      if (activeTabRef.current !== "chat") return;
      // 如果貼上目標是筆記 Textarea（data-note-paste 屬性），跳過全域處理
      const target = e.target as HTMLElement;
      if (target && (target.getAttribute('data-note-paste') === 'true' || target.closest('[data-note-paste="true"]'))) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            readFileAsBase64(file, (base64) => openEditor(base64, -1));
          }
        }
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [pendingImages]);

  const readFileAsBase64 = async (file: File, cb: (base64: string) => void) => {
    try {
      const dataUrl = await compressImage(file, 1920, 0.8);
      cb(dataUrl);
    } catch {
      const reader = new FileReader();
      reader.onload = (e) => {
        if (e.target?.result) {
          let dataUrl = e.target.result as string;
          if (dataUrl.startsWith('data:') && !dataUrl.startsWith('data:image/')) {
            dataUrl = dataUrl.replace(/^data:[^;]*;base64,/, 'data:image/png;base64,');
          }
          cb(dataUrl);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const openEditor = (src: string, index: number) => {
    setEditingImageSrc(src);
    setEditingImageIndex(index);
  };

  // 圖片編輯完成 → 開啟 OCR 確認（新圖片才 OCR，替換現有圖片直接更新）
  const handleEditorConfirm = (editedBase64: string) => {
    setEditingImageSrc(null);
    setEditingImageIndex(-1);
    if (editingImageIndex === -1) {
      // 新圖片：先 OCR 確認
      if (pendingImages.length >= 2) {
        toast.error("最多只能附上 2 張圖片");
        return;
      }
      setOcrPendingImage(editedBase64);
    } else {
      // 替換現有圖片：直接更新
      setPendingImages((prev) => {
        const next = [...prev];
        next[editingImageIndex] = editedBase64;
        return next;
      });
    }
  };

  // OCR 確認完成 → 加入圖片並填入問題文字
  const handleOcrConfirm = (text: string) => {
    if (ocrPendingImage) {
      setPendingImages((prev) => [...prev, ocrPendingImage]);
      setOcrPendingImage(null);
    }
    setInput((prev) => prev ? prev + "\n" + text : text);
    textareaRef.current?.focus();
  };

  const handleEditorCancel = () => {
    setEditingImageSrc(null);
    setEditingImageIndex(-1);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    if (pendingImages.length >= 2) { toast.error("最多只能附上 2 張圖片"); return; }
    readFileAsBase64(files[0], (base64) => openEditor(base64, -1));
    e.target.value = "";
  };

  const removeImage = (index: number) => setPendingImages((prev) => prev.filter((_, i) => i !== index));

  const handleSend = () => {
    const q = input.trim();
    if ((!q && pendingImages.length === 0) || isAsking) return;
    const displayContent = q || "（圖片提問）";
    const imgs = [...pendingImages];
    setMessages((prev) => [...prev, { role: "user", content: displayContent, imageUrls: imgs.length > 0 ? imgs : undefined, createdAt: Date.now() }]);
    setInput("");
    setPendingImages([]);
    setIsAsking(true);
    handleStreamAsk(displayContent, imgs, answerMode);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  const handleSelectSession = async (sid: number) => {
    setSessionId(sid);
    setMessages([]);
    setActiveTab("chat");
    setLoadingHistory(true);
    try {
      const history = await utils.tutorChat.getHistory.fetch({ sessionId: sid });
      if (history && history.length > 0) {
        const converted: Message[] = history.map((m: any) => ({
          role: m.role as "user" | "assistant",
          content: m.content,
          sources: m.sources ? (() => { try { return JSON.parse(m.sources); } catch { return []; } })() : [],
          createdAt: typeof m.createdAt === 'number' ? m.createdAt : new Date(m.createdAt).getTime(),
        }));
        setMessages(converted);
      } else {
        toast.info("此對話尚無訊息記錄，繼續提問即可延續");
      }
    } catch {
      toast.error("載入對話失敗，請重試");
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleNewChat = () => {
    setSessionId(undefined);
    setMessages([]);
    setPendingImages([]);
    setInput("");
    setSelectedChapterId(undefined);
    setSelectedChapterTitle(undefined);
  };

  const handleAskAboutChapter = (chapterId: number, chapterTitle: string) => {
    setSelectedChapterId(chapterId);
    setSelectedChapterTitle(chapterTitle);
    setScopePageInput("");
    setActiveTab("chat");
    setInput("");
    toast.info(`切換為「${chapterTitle}」章節提問模式`);
  };

  // 推薦問題：從 QA 動態生成
  const handleTutorBookChange = (nextBookId: number) => {
    if (!nextBookId || nextBookId === activeTutorBookId) return;
    setSelectedTutorBookId(nextBookId);
    setSelectedChapterId(undefined);
    setSelectedChapterTitle(undefined);
    setScopePageInput("");
    setSessionId(undefined);
    setMessages([]);
  };

  const handleScopeChapterChange = (chapterIdValue: string) => {
    const chapterId = parseInt(chapterIdValue);
    if (!chapterIdValue || !Number.isFinite(chapterId)) {
      setSelectedChapterId(undefined);
      setSelectedChapterTitle(undefined);
      return;
    }
    const chapter = scopeChapters.find((ch: any) => ch.id === chapterId);
    setSelectedChapterId(chapterId);
    setSelectedChapterTitle(chapter?.title ?? undefined);
    setScopePageInput("");
  };

  const setScopedPrompt = (prompt: string) => {
    setInput(prompt);
    setTimeout(() => textareaRef.current?.focus(), 50);
  };

  const sessionKey = typeof window !== 'undefined' ? `shown_q_${activeTutorBookId}` : '';
  const getShownQuestions = React.useCallback(() => { try { return JSON.parse(sessionStorage.getItem(sessionKey) ?? '[]'); } catch { return []; } }, [sessionKey]);
  const addShownQuestions = React.useCallback((qs: string[]) => { try { sessionStorage.setItem(sessionKey, JSON.stringify([...getShownQuestions(), ...qs].slice(-20))); } catch {} }, [sessionKey, getShownQuestions]);
  // useMemo 穩定陣列參考，避免每次 render 產生新陣列導致 tRPC query 重新 fetch
  // 限制最多 5 個問題、每個問題前 20 字，避免 URL 過長（414 錯誤）
  const excludeQuestions = React.useMemo(() => {
    const all: string[] = getShownQuestions();
    return all.slice(-5).map((q: string) => q.slice(0, 20));
  }, [activeTutorBookId]); // eslint-disable-line react-hooks/exhaustive-deps

  const {
    data: dynamicSuggestions,
    isLoading: suggestionsLoading,
    refetch: refetchSuggestions,
  } = trpc.tutorPublic.getDynamicSuggestions.useQuery(
    { bookIds: activeTutorBookId ? [activeTutorBookId] : [], excludeQuestions },
    {
      enabled: !!activeTutorBookId && !authLoading && !!user,
      staleTime: 0,
      gcTime: 0,
      refetchOnMount: true,
      retry: 1,
    }
  );

  // 記錄已顯示的推薦問題
  React.useEffect(() => {
    if (dynamicSuggestions && dynamicSuggestions.length > 0) {
      addShownQuestions(dynamicSuggestions.map((s: any) => s.question ?? s));
    }
  }, [dynamicSuggestions]);

  // null = 載入中顯示 skeleton
  const quickSuggestions = (authLoading || suggestionsLoading) ? null : (dynamicSuggestions ?? []);

  // 若有 displayTitle（從 URL 來的類科+老師名稱），不需等待書本載入
  if (bookLoading && !displayTitle) {
    return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;
  }

  return (
    <div className="flex flex-col bg-background overflow-hidden" style={{ height: '100dvh' }}>
      {/* 圖片編輯器 Modal */}
      {editingImageSrc && (
        <React.Suspense fallback={null}>
        <ImageEditorModal src={editingImageSrc} onConfirm={handleEditorConfirm} onCancel={handleEditorCancel} />
        </React.Suspense>
      )}

      {/* OCR 確認對話框 */}
      {ocrPendingImage && (
        <OcrConfirmDialog
          imageBase64={ocrPendingImage}
          bookTitle={book?.title ?? ""}
          onConfirm={handleOcrConfirm}
          onCancel={() => setOcrPendingImage(null)}
        />
      )}

      {/* 函授手寫筆記畫板覆蓋層 */}
      {lectureDrawingOpen && (
        <div className="fixed inset-0 z-50 bg-background flex flex-col">
          <DrawingCanvas
            noteMode={true}
            saveLabel="儲存筆記"
            backgroundImage={lectureDrawingBgImage}
            exportWithoutBackground
            hideImageTool={true}
            onSave={(imageDataUrl, pagesJson) => {
              if (!bookIdNum) return;
              lectureDrawingSaveMutation.mutate({
                bookId: bookIdNum,
                pageNumber: lectureDrawingPdfPage,  // 自動對應 PDF 頁碼
                source: "lecture",
                imageDataUrl,
                drawingJson: pagesJson,
                clearBackgroundImage: true,
              });
            }}
            onCancel={() => { setLectureDrawingOpen(false); setLectureDrawingBgImage(undefined); setLectureDrawingPdfPage(0); }}
          />
        </div>
      )}


      {/* 左側歷史抽屜 */}
      <HistorySidebar
        bookId={bookIdNum}
        currentSessionId={sessionId}
        onSelectSession={handleSelectSession}
        onNewChat={handleNewChat}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      {/* 隱藏 file inputs */}
      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileSelect} />
      <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFileSelect} />

      {/* 頂部導覽列 */}
      <div className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b border-border">
        <div className="max-w-4xl mx-auto px-4 h-14 flex items-center gap-3">
          {/* 歷史側欄按鈕：講義書本沒有 AI 對話，隱藏此按鈕 */}
          {false && !fromHandouts && (
            <Button variant="ghost" className="flex-shrink-0 text-sm gap-1.5 px-2.5" onClick={() => setSidebarOpen(true)} title="對話歷史">
              <PanelLeftOpen className="w-4 h-4" />
              <span>歷史對話</span>
            </Button>
          )}
          {fromHandouts ? (
            <Button variant="ghost" size="sm" className="flex-shrink-0 gap-1.5 px-2.5 text-sm" onClick={() => navigate("/smart-books?view=handouts&from=home")}>
              <ArrowLeft className="w-4 h-4" />
              <span>返回講義專區</span>
            </Button>
          ) : (
            <Button variant="ghost" size="icon" className="flex-shrink-0" onClick={() => navigate("/tutor")}>
              <ArrowLeft className="w-5 h-5" />
            </Button>
          )}
          {book?.coverImageUrl ? (
            <img src={book.coverImageUrl} alt={book.title ?? ""} className="w-8 h-10 object-cover rounded flex-shrink-0" />
          ) : (book as any)?.contentType === "handout" ? (
            <div className="w-8 h-10 overflow-hidden rounded flex-shrink-0">
              <HandoutCover title={book?.title} author={book?.author} totalPages={(book as any)?.totalPages} compact className="rounded" />
            </div>
          ) : (
            <div className="w-8 h-10 rounded bg-primary/10 flex items-center justify-center flex-shrink-0">
              <BookOpen className="w-4 h-4 text-primary" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="font-semibold text-sm truncate">{displayTitle ?? book?.title ?? "AI 助教"}</h1>
            {!displayTitle && book?.author && <p className="text-xs text-muted-foreground truncate">{book.author}</p>}
          </div>
          {book?.examType && <Badge variant="secondary" className="flex-shrink-0 text-xs">{book.examType}</Badge>}
          {/* 點數顯示 */}
          <CreditsDisplay />
        </div>
      </div>

      {/* Tab 切換列 - 一行滿版可滞動 */}
      <div className="sticky top-14 z-10 bg-background/95 backdrop-blur border-b border-border">
        <div className="relative">
          {/* 左漸層提示 */}
          <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-8 z-10 bg-gradient-to-r from-background/95 to-transparent flex items-center justify-start pl-1">
            <ChevronLeft className="w-4 h-4 text-muted-foreground/60" />
          </div>
          {/* 右漸層提示 */}
          <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 z-10 bg-gradient-to-l from-background/95 to-transparent flex items-center justify-end pr-1">
            <ChevronRight className="w-4 h-4 text-muted-foreground/60" />
          </div>
          <div className="flex justify-center overflow-x-auto" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
            {([
              { key: "chat", label: "智能問答", icon: MessageSquare },
              { key: "classroom", label: "智能課堂", icon: ClipboardList },
              { key: "lessonpoints", label: "智能知識", icon: BookOpen },
              { key: "chapters", label: "智能書本", icon: BookMarked },
              { key: "lecture", label: "智能影音", icon: GraduationCap },
              { key: "practice", label: "智能練題", icon: ListChecks },
              { key: "solve", label: "智能題庫", icon: Brain },
              { key: "drawing_notes", label: "手寫筆記", icon: PenLine },
              { key: "calendar", label: "智能考情", icon: Calendar },
              { key: "my_question_bank", label: "我的題庫", icon: BookOpen },
            ] as const).filter(({ key }) => isTabVisible(key)).map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                onClick={() => setActiveTab(key)}
                className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === key
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 訊息區域 */}
      <div className="flex-1 overflow-y-auto min-h-0" style={{ display: activeTab === "chat" ? "block" : "none", fontSize: `${chatFontSize}px` }}>
        <div className="max-w-4xl mx-auto px-4 py-6 w-full flex flex-col gap-6">
          {loadingHistory ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              <p className="text-sm text-muted-foreground">載入對話記錄中...</p>
            </div>
          ) : messages.length === 0 ? (
            <div className="text-center pt-4 pb-2">
              <div className="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-3">
                <Bot className="w-6 h-6 text-primary" />
              </div>
              <h2 className="text-lg font-bold text-foreground mb-1">{displayTitle ?? book?.title ?? "AI 助教"}</h2>
              {book?.author && (
                <p className="text-sm font-medium text-primary mb-1">✍️ 作者：{book.author} 老師</p>
              )}
              <p className="text-muted-foreground mb-4 max-w-md mx-auto text-sm">
                精準搜尋書本講義回答問題
              </p>
              {/* 推薦問題區 */}
              <div className="max-w-lg mx-auto">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-muted-foreground">建議問題</span>
                {quickSuggestions !== null && quickSuggestions.length > 0 && (
                  <button
                    onClick={() => {
                      addShownQuestions(quickSuggestions.map((s: any) => s.question ?? s));
                      refetchSuggestions();
                    }}
                    disabled={suggestionsLoading}
                    className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 transition-colors disabled:opacity-50"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" className={`w-3.5 h-3.5 ${suggestionsLoading ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                    換一批
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(quickSuggestions === null || suggestionsLoading) ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-16 rounded-xl bg-gradient-to-r from-muted via-muted/60 to-muted animate-pulse"
                      style={{ animationDelay: `${i * 120}ms` }}
                    >
                      <div className="h-2.5 bg-muted-foreground/10 rounded-full m-4 w-3/4" />
                      <div className="h-2 bg-muted-foreground/10 rounded-full mx-4 w-1/2" />
                    </div>
                  ))
                ) : quickSuggestions.length > 0 ? (
                  quickSuggestions.map((s: any, i: number) => (
                    <button
                      key={i}
                      className="text-left px-4 py-3 rounded-xl border border-border hover:border-primary/50 hover:bg-primary/5 transition-all text-sm text-muted-foreground hover:text-foreground"
                      style={{ animation: `fadeIn 0.3s ease ${i * 80}ms both` }}
                      onClick={() => {
                        const q = typeof s === 'string' ? s : (s.question ?? s);
                        if (isAsking) return;
                        setMessages((prev) => [...prev, { role: 'user', content: q, createdAt: Date.now() }]);
                        setInput('');
                        setIsAsking(true);
                        setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
                        handleStreamAsk(q, [], answerMode);
                      }}
                    >
                      {typeof s === 'string' ? s : (s.question ?? s)}
                    </button>
                  ))
                ) : (
                  <div className="col-span-2 text-sm text-muted-foreground text-center py-4">
                    直接輸入問題開始學習
                  </div>
                )}
              </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-6 w-full">
            {messages.map((msg, i) => (
              <MessageBubble
                key={i}
                message={msg}
                bookId={bookIdNum || undefined}
                question={msg.role === "assistant" && i > 0 ? messages[i - 1]?.content : undefined}
                subjectName={subjectName || undefined}
                onDetailAsk={(q) => {
                  if (isAsking) return;
                  setMessages((prev) => [...prev, { role: "user", content: q, createdAt: Date.now() }]);
                  setInput("");
                  setIsAsking(true);
                  setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
                  handleStreamAsk(q, [], "detail");
                }}
                onMarkDetailDone={() => {
                  setMessages((prev) => prev.map((m, idx) => idx === i ? { ...m, isDetailDone: true } : m));
                }}
                onFollowUp={(q) => {
                  if (isAsking) return;
                  setMessages((prev) => [...prev, { role: 'user', content: q, createdAt: Date.now() }]);
                  setInput('');
                  setIsAsking(true);
                  setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
                  handleStreamAsk(q, [], answerMode);
                }}
              />
            ))}
            </div>
          )
          }

          {isAsking && (
            <div className="flex gap-3">
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-muted border border-border flex items-center justify-center">
                <Bot className="w-4 h-4 text-primary" />
              </div>
              <div className="bg-card border border-border rounded-2xl rounded-tl-sm px-4 py-3">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <span className="text-base" style={{ animation: 'thinkingBounce 1.2s ease-in-out infinite', display: 'inline-block' }}>📖</span>
                  <span className="flex gap-1 items-center">
                    <span>正在搜尋講義內容</span>
                    <span className="flex gap-0.5">
                      {[0, 1, 2].map(i => (
                        <span key={i} className="w-1 h-1 rounded-full bg-primary/60 inline-block" style={{ animation: `thinkingBounce 1.2s ease-in-out ${i * 0.2}s infinite` }} />
                      ))}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* 練習題 Tab */}
            {activeTab === "practice" && (
        <div className="flex-1 overflow-y-auto min-h-0">
          <PracticeTab bookId={bookIdNum} subjectName={subjectName || undefined} bookTitle={book?.title || undefined} isTabVisible={isTabVisible} />
        </div>
      )}
      {/* 智能題庫 Tab */}
      {activeTab === "solve" && (
        <div className="flex-1 overflow-hidden min-h-0 flex flex-col">
          <React.Suspense fallback={<div className="flex-1 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>}>
          <SmartSolveTab
            key={solveTabKey}
            smartBookId={bookIdNum}
            bookId={bookIdNum}
            subjectName={subjectName || undefined}
            onAskAI={(q) => { setInput(q); setActiveTab('chat'); setTimeout(() => textareaRef.current?.focus(), 100); }}
            initialSessionId={solveTabSessionId}
            initialSolveBookId={solveTabSolveBookId}
            initialQuestionId={solveTabQuestionId}
            onSwitchToChapters={(page) => { setChaptersJumpPage(page); setActiveTab('chapters'); }}
          />
          </React.Suspense>
        </div>
      )}
      {/* 知識點 Tab */}
      {activeTab === "lessonpoints" && (
        <div className="flex-1 overflow-y-auto min-h-0">
          <LessonPointsTab bookId={bookIdNum} subjectName={subjectName || undefined} onAskAI={(q) => { setInput(q); setActiveTab('chat'); setTimeout(() => textareaRef.current?.focus(), 100); }} />
        </div>
      )}

      {/* 章節瀏覽 Tab（用 display:none 隱藏而非條件渲染，保持 state 不被清空） */}
      <React.Suspense fallback={<div className="flex-1 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>}>
      <div className="flex-1 overflow-hidden min-h-0 flex flex-col" style={{ display: activeTab === 'chapters' ? 'flex' : 'none' }}>
        <ChaptersTab bookId={bookIdNum} pdfUrl={book?.pdfUrl} onAskAboutChapter={handleAskAboutChapter} fontSize={chatFontSize} externalMessages={chapterChatMessages} onMessagesChange={setChapterChatMessages} externalSessionId={chapterSessionId} onSessionIdChange={setChapterSessionId} subjectId={subjectIdFromUrl} externalJumpPage={chaptersJumpPage ?? undefined} onJumpConsumed={() => setChaptersJumpPage(null)} onSwitchToSolveTab={(sessionId, solveBookId, questionId) => { setSolveTabSessionId(sessionId); setSolveTabSolveBookId(solveBookId); setSolveTabQuestionId(questionId ?? null); setSolveTabKey(k => k + 1); setActiveTab('solve'); }} />
      </div>
      </React.Suspense>

      {/* AI 課堂 Tab */}
      {activeTab === "classroom" && (
        <div className="flex-1 overflow-y-auto min-h-0">
          <AIClassroomTab bookId={bookIdNum} subjectId={subjectIdFromUrl} />
        </div>
      )}

      {/* 智能影音 Tab（用 display:none 隱藏而非條件渲染，保持 state 不被清空） */}
      <div className="flex-1 overflow-hidden min-h-0" style={{ display: activeTab === 'lecture' ? 'flex' : 'none', flexDirection: 'column' }}>
        <LectureCourseTab subjectId={subjectIdFromUrl} bookId={bookIdNum || undefined} jumpTo={lectureJumpTo} onJumpConsumed={() => setLectureJumpTo(null)}         onOpenHandwriting={(bgImage, pdfPage) => { setLectureDrawingBgImage(bgImage); setLectureDrawingPdfPage(pdfPage ?? 0); setLectureDrawingOpen(true); }} />
      </div>

      {/* 智能考情 Tab */}
      {activeTab === "calendar" && (
        <div className="flex-1 overflow-hidden min-h-0">
          <React.Suspense fallback={<div className="flex-1 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>}>
          <CalendarTab bookId={bookIdNum} subjectId={subjectIdFromUrl} subjectName={subjectName || undefined} />
          </React.Suspense>
        </div>
      )}

      {/* 手寫筆記 Tab */}
      {activeTab === "drawing_notes" && (
        <div className="flex-1 overflow-hidden min-h-0">
          <DrawingNotesTab bookId={bookIdNum} onGoToPage={(pg) => { setChaptersJumpPage(pg); setActiveTab('chapters'); }} onSwitchToLecture={(unitId, timeSec) => { setLectureJumpTo({ unitId, timeSec }); setActiveTab('lecture'); }} />
        </div>
      )}

      {/* 我的題庫 Tab */}
      {activeTab === "my_question_bank" && (
        <div className="flex-1 overflow-hidden min-h-0 flex flex-col">
          <React.Suspense fallback={<div className="flex-1 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>}>
            <MyQuestionBankTab bookId={bookIdNum || undefined} />
          </React.Suspense>
        </div>
      )}

      {/* 輸入區域（僅 chat tab 顯示） */}
      <div className="sticky bottom-0 bg-background/95 backdrop-blur border-t border-border" style={{ display: activeTab === "chat" ? "block" : "none" }}>
        <div className="max-w-4xl mx-auto px-4 pt-3 pb-2 space-y-2">
          {/* 章節限制提示 */}
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-2">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <BookOpen className="w-4 h-4 text-primary" />
              <span>{teacherLabel || "助教"}先幫你鎖定回答範圍</span>
            </div>
            {availableTutorBooks.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {availableTutorBooks.map((b: any) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => handleTutorBookChange(Number(b.id))}
                    className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${
                      Number(b.id) === activeTutorBookId
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-background text-muted-foreground border-border hover:border-primary/50 hover:text-foreground"
                    }`}
                    title={b.title ?? ""}
                  >
                    <span className="inline-block max-w-[180px] truncate align-bottom">{b.title}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_120px_auto] gap-2">
              <select
                className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                value={selectedChapterId ?? ""}
                onChange={(e) => handleScopeChapterChange(e.target.value)}
              >
                <option value="">整本書</option>
                {scopeChapters.map((chapter: any) => (
                  <option key={chapter.id} value={chapter.id}>
                    {chapter.title}
                  </option>
                ))}
              </select>
              <Input
                value={scopePageInput}
                onChange={(e) => {
                  setScopePageInput(e.target.value.replace(/[^\d]/g, ""));
                  if (e.target.value.trim()) {
                    setSelectedChapterId(undefined);
                    setSelectedChapterTitle(undefined);
                  }
                }}
                placeholder="頁碼"
                className="h-9"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9"
                onClick={() => {
                  setSelectedChapterId(undefined);
                  setSelectedChapterTitle(undefined);
                  setScopePageInput("");
                }}
              >
                清除範圍
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {["整理這個範圍的重點", "用例題解釋", "列出常考陷阱", "只出 1 題檢測我，先不要給答案"].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => setScopedPrompt(prompt)}
                  className="px-3 py-1.5 rounded-full bg-background border border-border text-xs text-muted-foreground hover:text-foreground hover:border-primary/50 transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
          {selectedChapterTitle && (
            <div className="flex items-center gap-2 px-3 py-1.5 bg-primary/10 rounded-lg text-xs">
              <BookMarked className="w-3.5 h-3.5 text-primary flex-shrink-0" />
              <span className="text-primary font-medium flex-1 truncate">限制範圍：{selectedChapterTitle}</span>
              <button
                className="text-muted-foreground hover:text-foreground ml-auto"
                onClick={() => { setSelectedChapterId(undefined); setSelectedChapterTitle(undefined); }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {pendingImages.length > 0 && (
            <div className="flex gap-2 flex-wrap">
              {pendingImages.map((img, i) => (
                <div key={i} className="relative group">
                  <img
                    src={img}
                    alt={`圖片 ${i + 1}`}
                    className="w-16 h-16 object-cover rounded-lg border border-border cursor-pointer hover:opacity-80 transition-opacity"
                    onClick={() => openEditor(img, i)}
                  />
                  <button
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-destructive text-destructive-foreground rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={() => removeImage(i)}
                  >
                    <X className="w-3 h-3" />
                  </button>
                  <div className="absolute bottom-0.5 left-0 right-0 text-center text-white text-[9px] opacity-0 group-hover:opacity-100 bg-black/50 rounded-b-lg py-0.5">
                    點擊編輯
                  </div>
                </div>
              ))}
              {pendingImages.length < 2 && (
                <div className="text-xs text-muted-foreground self-center">還可加 {2 - pendingImages.length} 張</div>
              )}
            </div>
          )}

          {/* 簡答 / 詳解切換 */}
          <div className="flex items-center gap-1 mb-1">
            <span className="text-xs text-muted-foreground mr-1">回答模式：</span>
            <button
              onClick={() => setAnswerMode("brief")}
              className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                answerMode === "brief"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              ⚡ 簡答（快）
            </button>
            <button
              onClick={() => setAnswerMode("detail")}
              className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                answerMode === "detail"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              📚 詳解（完整）
            </button>
          </div>

          <div className="flex gap-2 items-end">
            <div className="flex gap-1 flex-shrink-0">
              <Button variant="ghost" size="icon" className="h-11 w-9 rounded-xl text-muted-foreground hover:text-foreground" title="拍照" disabled={pendingImages.length >= 2} onClick={() => cameraInputRef.current?.click()}>
                <Camera className="w-4 h-4" />
              </Button>
              <Button variant="ghost" size="icon" className="h-11 w-9 rounded-xl text-muted-foreground hover:text-foreground" title="上傳圖片" disabled={pendingImages.length >= 2} onClick={() => fileInputRef.current?.click()}>
                <ImagePlus className="w-4 h-4" />
              </Button>
              <Button
                variant="ghost" size="icon" className="h-11 w-9 rounded-xl text-muted-foreground hover:text-foreground" title="貼上圖片（Ctrl+V）" disabled={pendingImages.length >= 2}
                onClick={async () => {
                  try {
                    const items = await navigator.clipboard.read();
                    for (const item of items) {
                      for (const type of item.types) {
                        if (type.startsWith("image/")) {
                          const blob = await item.getType(type);
                          readFileAsBase64(new File([blob], "pasted.png", { type }), (base64) => openEditor(base64, -1));
                          return;
                        }
                      }
                    }
                    toast.info("剪貼簿中沒有圖片，請直接按 Ctrl+V 貼上");
                  } catch { toast.info("請直接按 Ctrl+V 貼上圖片"); }
                }}
              >
                <Clipboard className="w-4 h-4" />
              </Button>
            </div>

            <Textarea
              ref={textareaRef}
              className="flex-1 min-h-[44px] max-h-[200px] resize-none rounded-xl text-sm"
              placeholder={pendingImages.length > 0 ? "描述圖片中的問題，或直接送出讓 AI 分析..." : "輸入問題，或拍照上傳題目（Enter 送出，Shift+Enter 換行）"}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={1}
            />
            <Button
              size="icon" className="flex-shrink-0 h-11 w-11 rounded-xl"
              disabled={(!input.trim() && pendingImages.length === 0) || isAsking}
              onClick={handleSend}
            >
              {isAsking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </Button>
          </div>
          <div className="flex items-center justify-between mt-1">
            <p className="text-xs text-muted-foreground">AI 回答基於書本講義內容，僅供學習參考</p>
            {(messages.length > 0 || sessionId) && (
              <button
                onClick={handleNewChat}
                disabled={isAsking}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive transition-colors disabled:opacity-40"
                title="清除對話，開始新的提問"
              >
                <Eraser className="w-3 h-3" />
                清除對話
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}


