import React, { useState } from "react";
import { trpc } from "@/lib/trpc";
import { AdminNavbar } from "@/components/AdminNavbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  Plus, Pencil, Trash2, BookOpen, FileText, MessageSquare,
  ChevronUp, ChevronDown, Eye, EyeOff, Settings, GripVertical,
  CheckCircle, Circle, AlertCircle, Coins, Sparkles, Loader2,
  Image as ImageIcon, Upload, BookMarked, Layers, X, Camera,
} from "lucide-react";
import { useLocation, useParams } from "wouter";

type QAType = "case_study" | "question" | "notice";

interface Option {
  label: string;
  text: string;
  isCorrect: boolean;
}

interface UnitQA {
  id: number;
  qaType: QAType;
  pageRef: number | null;
  caseLabel: string | null;
  displayText: string;
  questionText: string | null;
  options: Option[] | null;
  correctAnswer: string | null;
  explanation: string | null;
  sortOrder: number;
  isActive: number;
  chapterId: number | null;
}

const QA_TYPE_LABELS: Record<QAType, { label: string; icon: any; color: string }> = {
  case_study: { label: "案例學習", icon: BookOpen, color: "bg-blue-100 text-blue-700 border-blue-200" },
  question: { label: "互動問答", icon: MessageSquare, color: "bg-green-100 text-green-700 border-green-200" },
  notice: { label: "提示說明", icon: AlertCircle, color: "bg-yellow-100 text-yellow-700 border-yellow-200" },
};

const DEFAULT_OPTIONS: Option[] = [
  { label: "A", text: "", isCorrect: false },
  { label: "B", text: "", isCorrect: false },
  { label: "C", text: "", isCorrect: false },
  { label: "D", text: "", isCorrect: false },
];

export default function AdminSmartBookUnitQA() {
  const [location, navigate] = useLocation();
  const routeParams = useParams<{ bookId?: string }>();
  const queryParams = new URLSearchParams(location.split("?")[1] || "");
  // 支援路徑參數 /admin/smart-book-unit-qa/:bookId 和 query string ?bookId=xxx
  const bookId = parseInt(routeParams.bookId || queryParams.get("bookId") || "0");
  const bookTitle = decodeURIComponent(queryParams.get("title") || "");

  const [selectedChapterId, setSelectedChapterId] = useState<number | undefined>(undefined);
  const [showEditor, setShowEditor] = useState(false);
  const [editingQA, setEditingQA] = useState<UnitQA | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  // 表單狀態
  const [form, setForm] = useState({
    qaType: "question" as QAType,
    pageRef: "",
    caseLabel: "",
    displayText: "",
    questionText: "",
    options: DEFAULT_OPTIONS.map(o => ({ ...o })),
    correctAnswer: "",
    explanation: "",
    sortOrder: 0,
    isActive: true,
  });

  // 書本設定
  const [settingsForm, setSettingsForm] = useState({
    initialCredits: 30,
    verifyBonusCredits: 1,
    questionCost: 1,
    challengeEnabled: true,
    challengeQuestionCount: 5,
    challengeRewardCredits: 3,
    chapterVerifyEnabled: true,
  });

  const { data: chaptersData } = trpc.smartBookStudent.getChapters.useQuery(
    { bookId },
    { enabled: bookId > 0 }
  );
  const chapters = chaptersData?.chapters ?? [];

  const { data: qaList, refetch } = trpc.smartBookLearningAdmin.listUnitQA.useQuery(
    { bookId, chapterId: selectedChapterId },
    { enabled: bookId > 0 }
  );

  const { data: settings, refetch: refetchSettings } = trpc.smartBookLearningAdmin.getSettings.useQuery(
    { bookId },
    { enabled: bookId > 0, onSuccess: (data: any) => {
      setSettingsForm({
        initialCredits: data.initialCredits,
        verifyBonusCredits: data.verifyBonusCredits,
        questionCost: data.questionCost,
        challengeEnabled: data.challengeEnabled === 1,
        challengeQuestionCount: data.challengeQuestionCount,
        challengeRewardCredits: data.challengeRewardCredits,
        chapterVerifyEnabled: data.chapterVerifyEnabled === 1,
      });
    }}
  );

  const createMutation = trpc.smartBookLearningAdmin.createUnitQA.useMutation({
    onSuccess: () => { toast.success("已新增"); setShowEditor(false); refetch(); },
    onError: (e) => toast.error("新增失敗：" + e.message),
  });

  const updateMutation = trpc.smartBookLearningAdmin.updateUnitQA.useMutation({
    onSuccess: () => { toast.success("已更新"); setShowEditor(false); setEditingQA(null); refetch(); },
    onError: (e) => toast.error("更新失敗：" + e.message),
  });

  const deleteMutation = trpc.smartBookLearningAdmin.deleteUnitQA.useMutation({
    onSuccess: () => { toast.success("已刪除"); refetch(); },
    onError: (e) => toast.error("刪除失敗：" + e.message),
  });

  const updateSettingsMutation = trpc.smartBookLearningAdmin.updateSettings.useMutation({
    onSuccess: () => { toast.success("設定已儲存"); setShowSettings(false); refetchSettings(); },
    onError: (e) => toast.error("儲存失敗：" + e.message),
  });

  // 分頁切換
  const [activeTab, setActiveTab] = useState<"qa" | "lesson">("lesson");

  // 截圖貼上選擇視窗 state
  const [showScreenshotDialog, setShowScreenshotDialog] = useState(false);
  const [screenshotBase64, setScreenshotBase64] = useState<string>(""); // base64 data URL
  const [screenshotMimeType, setScreenshotMimeType] = useState("image/png");
  const [screenshotHint, setScreenshotHint] = useState(""); // 圖片重點觀念說明
  const [isGeneratingFromScreenshot, setIsGeneratingFromScreenshot] = useState(false);

  // 引導式知識點狀態
  const [showLessonEditor, setShowLessonEditor] = useState(false);
  const [editingLesson, setEditingLesson] = useState<any | null>(null);
  const [lessonSelectedChapterId, setLessonSelectedChapterId] = useState<number | undefined>(undefined);
  const [currentPdfPage, setCurrentPdfPage] = useState(1); // 目前 PDF 頁碼
  const [showPdfPanel, setShowPdfPanel] = useState(true); // 是否顯示 PDF 左側面板
  const pdfUrl = chaptersData?.book?.pdfUrl ?? "";
  const [lessonForm, setLessonForm] = useState({
    explanation: "",
    question: "",
    optionA: "",
    optionB: "",
    optionC: "",
    optionD: "",
    correctOption: "A" as "A" | "B" | "C" | "D",
    hint: "",
    imageUrl: "",
    imageHint: "",
    sortOrder: 0,
    isPublished: false,
    sourcePage: 0, // 來源 PDF 頁碼
  });
  const [lessonImagePreview, setLessonImagePreview] = useState("");
  const [isUploadingLessonImage, setIsUploadingLessonImage] = useState(false);
  const [showLessonGenDialog, setShowLessonGenDialog] = useState(false);
  const [lessonGenReplaceExisting, setLessonGenReplaceExisting] = useState(false);
   const [lessonGenCount, setLessonGenCount] = useState(6); // 生成知識點數量，預設 6 個
  // 全書批次生成相關 state
  const [showBatchGenDialog, setShowBatchGenDialog] = useState(false);
  const [batchGenCount, setBatchGenCount] = useState(6);
  const [batchGenSkipExisting, setBatchGenSkipExisting] = useState(true);
  const [batchGenReplaceExisting, setBatchGenReplaceExisting] = useState(false);
  const [batchGenResult, setBatchGenResult] = useState<any>(null);
  const batchGenerateMutation = trpc.lessonPointsAdmin.batchGenerateByBook.useMutation({
    onSuccess: (data) => {
      setBatchGenResult(data);
      refetchLessonPoints();
      toast.success(`全書批次生成完成！共生成 ${data.totalGenerated} 個知識點，跳過 ${data.totalSkipped} 個章節`);
    },
    onError: (e) => toast.error('批次生成失敗：' + e.message),
  });
  // 取得引導式知識點列表
  const { data: lessonPointsData, refetch: refetchLessonPoints } = trpc.lessonPointsAdmin.list.useQuery(
    { chapterId: lessonSelectedChapterId, bookId },
    { enabled: bookId > 0 && activeTab === "lesson" }
  );
  const lessonPointsList = lessonPointsData?.lessonPoints ?? [];

  // 引導式知識點 mutations
  const createLessonMutation = trpc.lessonPointsAdmin.create.useMutation({
    onSuccess: () => { toast.success("已新增知識點"); setShowLessonEditor(false); refetchLessonPoints(); },
    onError: (e) => toast.error("新增失敗：" + e.message),
  });
  const updateLessonMutation = trpc.lessonPointsAdmin.update.useMutation({
    onSuccess: () => { toast.success("已更新知識點"); setShowLessonEditor(false); setEditingLesson(null); refetchLessonPoints(); },
    onError: (e) => toast.error("更新失敗：" + e.message),
  });
  const deleteLessonMutation = trpc.lessonPointsAdmin.delete.useMutation({
    onSuccess: () => { toast.success("已刪除知識點"); refetchLessonPoints(); },
    onError: (e) => toast.error("刪除失敗：" + e.message),
  });
  const generateLessonsMutation = trpc.lessonPointsAdmin.generateByAI.useMutation({
    onSuccess: (data: any) => {
      toast.success(`AI 已生成 ${data.generated} 個知識點！`);
      setShowLessonGenDialog(false);
      refetchLessonPoints();
    },
    onError: (e) => toast.error("AI 生成失敗：" + e.message),
  });
  const publishChapterMutation = trpc.lessonPointsAdmin.publishChapter.useMutation({
    onSuccess: () => {
      toast.success("已發布所有知識點！學生現在可以看到引導式學習");
      refetchLessonPoints();
    },
    onError: (e) => toast.error("發布失敗：" + e.message),
  });
  const publishAllMutation = trpc.lessonPointsAdmin.publishAllChapters.useMutation({
    onSuccess: (data: any) => {
      toast.success(`全書一鍵發布完成！共 ${data.total} 個知識點已發布，學生現在可以看到引導式學習`);
      refetchLessonPoints();
    },
    onError: (e) => toast.error("全書發布失敗：" + e.message),
  });
  const uploadLessonImageMutation = trpc.lessonPointsAdmin.uploadImage.useMutation({
    onSuccess: (data: any) => {
      setLessonForm(f => ({ ...f, imageUrl: data.url }));
      setIsUploadingLessonImage(false);
      toast.success("圖片上傳成功");
    },
    onError: (e) => { setIsUploadingLessonImage(false); toast.error("圖片上傳失敗：" + e.message); },
  });

  // 截圖上傳到 S3 mutation
  const uploadScreenshotMutation = trpc.lessonPointsAdmin.uploadImage.useMutation({
    onError: (e) => toast.error("截圖上傳失敗：" + e.message),
  });

  // 全局 paste 事件監聽（在 lesson tab 下才啟動）
  const handleGlobalPaste = React.useCallback((e: ClipboardEvent) => {
    if (activeTab !== "lesson") return;
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (!file) continue;
        const reader = new FileReader();
        reader.onload = (ev) => {
          const dataUrl = ev.target?.result as string;
          setScreenshotBase64(dataUrl);
          setScreenshotMimeType(item.type);
          setScreenshotHint("");
          setShowScreenshotDialog(true);
        };
        reader.readAsDataURL(file);
        e.preventDefault();
        break;
      }
    }
  }, [activeTab]);

  React.useEffect(() => {
    document.addEventListener("paste", handleGlobalPaste);
    return () => document.removeEventListener("paste", handleGlobalPaste);
  }, [handleGlobalPaste]);

  // 用截圖 AI 生成新知識點
  const handleGenerateFromScreenshot = async () => {
    if (!lessonSelectedChapterId) {
      toast.error("請先選擇章節");
      return;
    }
    if (!screenshotBase64) return;
    setIsGeneratingFromScreenshot(true);
    try {
      // 1. 先上傳截圖到 S3
      const base64Data = screenshotBase64.split(",")[1];
      const uploadResult = await uploadScreenshotMutation.mutateAsync({ base64: base64Data, mimeType: screenshotMimeType });
      const imageUrl = uploadResult.url;
      // 2. 用圖片 URL 呼叫 AI 生成知識點
      await generateLessonsMutation.mutateAsync({
        bookId,
        chapterId: lessonSelectedChapterId,
        count: 1,
        imageUrl,
        imageHint: screenshotHint || undefined,
        replaceExisting: false,
      });
      setShowScreenshotDialog(false);
      setScreenshotBase64("");
      setScreenshotHint("");
      toast.success("已根據截圖生成新知識點！");
    } catch (e: any) {
      toast.error("生成失敗：" + e.message);
    } finally {
      setIsGeneratingFromScreenshot(false);
    }
  };

  // 用截圖貼入現有知識點的圖片
  const handlePasteToLesson = async (lessonId: number) => {
    if (!screenshotBase64) return;
    setIsGeneratingFromScreenshot(true);
    try {
      const base64Data = screenshotBase64.split(",")[1];
      const uploadResult = await uploadScreenshotMutation.mutateAsync({ base64: base64Data, mimeType: screenshotMimeType });
      const imageUrl = uploadResult.url;
      await updateLessonMutation.mutateAsync({
        id: lessonId,
        imageUrl,
        imageHint: screenshotHint || null,
      });
      setShowScreenshotDialog(false);
      setScreenshotBase64("");
      setScreenshotHint("");
      toast.success("圖片已更新到知識點！");
    } catch (e: any) {
      toast.error("更新失敗：" + e.message);
    } finally {
      setIsGeneratingFromScreenshot(false);
    }
  };

  const resetMyProgressMutation = trpc.lessonPointsAdmin.resetMyProgress.useMutation({
    onSuccess: (data: any) => {
      toast.success(`已清空 ${data.cleared} 筆學習進度，現在可以重新測試學生視角！`);
      refetchLessonPoints();
    },
    onError: (e) => toast.error("清空進度失敗：" + e.message),
  });

  const handleLessonImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => setLessonImagePreview(ev.target?.result as string);
    reader.readAsDataURL(file);
    // 上傳圖片
    setIsUploadingLessonImage(true);
    const reader2 = new FileReader();
    reader2.onload = (ev) => {
      const base64 = (ev.target?.result as string).split(",")[1];
      uploadLessonImageMutation.mutate({ base64, mimeType: file.type });
    };
    reader2.readAsDataURL(file);
  };

  const openCreateLesson = (chapterId?: number) => {
    setEditingLesson(null);
    setLessonImagePreview("");
    setLessonForm({
      explanation: "",
      question: "",
      optionA: "",
      optionB: "",
      optionC: "",
      optionD: "",
      correctOption: "A",
      hint: "",
      imageUrl: "",
      imageHint: "",
      sortOrder: lessonPointsList.length * 10,
      isPublished: false,
      sourcePage: currentPdfPage, // 自動帶入目前 PDF 頁碼
    });
    setShowLessonEditor(true);
  };

  const openEditLesson = (lp: any) => {
    setEditingLesson(lp);
    // options 已由 list API 解析為陣列，需過濾掉「我還不太懂」選項
    const opts = Array.isArray(lp.options)
      ? lp.options.filter((o: string) => !o.includes("我還不太懂"))
      : (typeof lp.options === 'string' ? JSON.parse(lp.options || '[]') : []).filter((o: string) => !o.includes("我還不太懂"));
    const correctIdx = lp.correctIndex ?? 0;
    const correctLetters: ("A" | "B" | "C" | "D")[] = ["A", "B", "C", "D"];
    setLessonImagePreview(lp.imageUrl || "");
    setLessonForm({
      explanation: lp.explanation || "",
      question: lp.question || "",
      optionA: opts[0] || "",
      optionB: opts[1] || "",
      optionC: opts[2] || "",
      optionD: opts[3] || "",
      correctOption: correctLetters[correctIdx] || "A",
      hint: lp.hint || "",
      imageUrl: lp.imageUrl || "",
      imageHint: lp.imageHint || "",
      sortOrder: lp.sortOrder || 0,
      isPublished: lp.isPublished === 1,
      sourcePage: lp.sourcePage || 0,
    });
    setShowLessonEditor(true);
  };

  const handleSaveLesson = () => {
    const letterToIndex: Record<string, number> = { A: 0, B: 1, C: 2, D: 3 };
    const opts = [lessonForm.optionA, lessonForm.optionB, lessonForm.optionC, lessonForm.optionD].filter(Boolean);
    const correctIndex = letterToIndex[lessonForm.correctOption] ?? 0;
    if (!lessonForm.explanation || !lessonForm.question || opts.length < 2) {
      toast.error("請填寫譛解、問題和至少 2 個選項");
      return;
    }
    if (editingLesson) {
      updateLessonMutation.mutate({
        id: editingLesson.id,
        explanation: lessonForm.explanation,
        question: lessonForm.question,
        options: opts,
        correctIndex,
        hint: lessonForm.hint || null,
        imageUrl: lessonForm.imageUrl || null,
        imageHint: lessonForm.imageHint || null,
        sortOrder: lessonForm.sortOrder,
        isPublished: lessonForm.isPublished,
        sourcePage: lessonForm.sourcePage || null,
      });
    } else {
      createLessonMutation.mutate({
        chapterId: lessonSelectedChapterId || (chapters?.[0]?.id ?? 0),
        bookId,
        explanation: lessonForm.explanation,
        question: lessonForm.question,
        options: opts,
        correctIndex,
        hint: lessonForm.hint || null,
        imageUrl: lessonForm.imageUrl || null,
        imageHint: lessonForm.imageHint || null,
        needsImage: false,
        sourcePage: lessonForm.sourcePage || null,
      });
    }
  };

  // AI 自動備課
  const [showAutoGenDialog, setShowAutoGenDialog] = useState(false);
  const [autoGenReplaceExisting, setAutoGenReplaceExisting] = useState(false);
  const [autoGenPolling, setAutoGenPolling] = useState(false);
  const autoGenMutation = trpc.smartBookLearningAdmin.autoGenerateUnitQA.useMutation({
    onSuccess: (data: any) => {
      toast.success(data.message || `AI 備課任務已啟動！正在為 ${data.chaptersCount} 個章節生成學習腳本，請稍後刷新頁面查看結果。`);
      setShowAutoGenDialog(false);
      // 啟動輪詢：每 5 秒自動刷新一次，最多 12 次（1 分鐘）
      setAutoGenPolling(true);
      let pollCount = 0;
      const pollInterval = setInterval(() => {
        pollCount++;
        refetch();
        if (pollCount >= 12) {
          clearInterval(pollInterval);
          setAutoGenPolling(false);
          toast.success('AI 備課完成！請查看生成的學習項目。');
        }
      }, 5000);
    },
    onError: (e: any) => toast.error("AI 備課失敗：" + e.message),
  });

  const openCreate = () => {
    setEditingQA(null);
    setForm({
      qaType: "question",
      pageRef: "",
      caseLabel: "",
      displayText: "",
      questionText: "",
      options: DEFAULT_OPTIONS.map(o => ({ ...o })),
      correctAnswer: "",
      explanation: "",
      sortOrder: (qaList?.length || 0) * 10,
      isActive: true,
    });
    setShowEditor(true);
  };

  const openEdit = (qa: UnitQA) => {
    setEditingQA(qa);
    setForm({
      qaType: qa.qaType,
      pageRef: qa.pageRef?.toString() || "",
      caseLabel: qa.caseLabel || "",
      displayText: qa.displayText,
      questionText: qa.questionText || "",
      options: qa.options ? qa.options.map(o => ({ ...o })) : DEFAULT_OPTIONS.map(o => ({ ...o })),
      correctAnswer: qa.correctAnswer || "",
      explanation: qa.explanation || "",
      sortOrder: qa.sortOrder,
      isActive: qa.isActive === 1,
    });
    setShowEditor(true);
  };

  const handleSave = () => {
    if (!form.displayText.trim()) {
      toast.error("請填寫顯示文字");
      return;
    }
    if (form.qaType === "question") {
      if (!form.questionText.trim()) { toast.error("請填寫問題文字"); return; }
      if (!form.correctAnswer) { toast.error("請選擇正確答案"); return; }
      const hasEmptyOption = form.options.some(o => !o.text.trim());
      if (hasEmptyOption) { toast.error("請填寫所有選項內容"); return; }
    }

    const payload = {
      bookId,
      chapterId: selectedChapterId,
      qaType: form.qaType,
      pageRef: form.pageRef ? parseInt(form.pageRef) : undefined,
      caseLabel: form.caseLabel || undefined,
      displayText: form.displayText,
      questionText: form.qaType === "question" ? form.questionText : undefined,
      options: form.qaType === "question" ? form.options : undefined,
      correctAnswer: form.qaType === "question" ? form.correctAnswer : undefined,
      explanation: form.qaType === "question" ? form.explanation : undefined,
      sortOrder: form.sortOrder,
    };

    if (editingQA) {
      updateMutation.mutate({ id: editingQA.id, ...payload, isActive: form.isActive });
    } else {
      createMutation.mutate(payload);
    }
  };

  const handleSaveSettings = () => {
    updateSettingsMutation.mutate({ bookId, ...settingsForm });
  };

  if (!bookId) {
    return (
      <div className="min-h-screen bg-gray-50">
        <AdminNavbar />
        <div className="flex items-center justify-center py-32 text-gray-400">
          <AlertCircle className="w-6 h-6 mr-2" />請從書本管理頁面進入
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <AdminNavbar />
      <div className="px-4 py-4">
        {/* 標題 */}
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-xl font-bold text-gray-900">單元互動QA備課</h1>
            <p className="text-gray-500 mt-0.5 text-sm">
              {bookTitle ? `《${bookTitle}》` : `書本 #${bookId}`}
              　設計案例學習、互動問答、提示說明，學生用按鈕互動學習
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowSettings(true)}>
              <Settings className="w-4 h-4 mr-1" />書本設定
            </Button>
            <Button
              variant="outline" size="sm"
              onClick={() => setShowAutoGenDialog(true)}
              className="border-purple-300 text-purple-700 hover:bg-purple-50"
            >
              <Sparkles className="w-4 h-4 mr-1" />AI 自動備課
            </Button>
            <Button size="sm" onClick={openCreate}>
              <Plus className="w-4 h-4 mr-1" />新增項目
            </Button>
          </div>
        </div>

        {/* 分頁切換 */}
        <div className="flex gap-1 mb-6 bg-gray-100 rounded-xl p-1">
          <button
            onClick={() => setActiveTab("lesson")}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-medium transition-colors ${activeTab === "lesson" ? "bg-white text-indigo-700 shadow-sm" : "text-gray-500 hover:text-gray-700"}`}
          >
            <BookMarked className="w-4 h-4" />
            引導式知識點
            <span className="text-xs bg-indigo-100 text-indigo-600 px-1.5 py-0.5 rounded-full">新</span>
          </button>
          <button
            onClick={() => setActiveTab("qa")}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-medium transition-colors ${activeTab === "qa" ? "bg-white text-gray-800 shadow-sm" : "text-gray-500 hover:text-gray-700"}`}
          >
            <Layers className="w-4 h-4" />
            單元互動 QA
          </button>
        </div>

        {/* ===== 引導式知識點分頁 ===== */}
        {activeTab === "lesson" && (
          <div className="flex gap-4" style={{ minHeight: 'calc(100vh - 160px)' }}>
            {/* 左側：PDF 預覽面板 */}
            {showPdfPanel && pdfUrl && (
              <div className="flex-shrink-0 flex flex-col bg-white rounded-xl border border-gray-200 overflow-hidden" style={{ width: '50%' }}>
                <div className="flex items-center justify-between px-3 py-2 border-b border-gray-100 bg-gray-50">
                  <span className="text-sm font-medium text-gray-700">📄 PDF 對照</span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-500">第 {currentPdfPage} 頁</span>
                    <button
                      className="text-xs text-gray-400 hover:text-gray-600 px-1"
                      onClick={() => setCurrentPdfPage(p => Math.max(1, p - 1))}
                    >←</button>
                    <input
                      type="number"
                      min={1}
                      value={currentPdfPage}
                      onChange={e => setCurrentPdfPage(Math.max(1, parseInt(e.target.value) || 1))}
                      className="w-12 text-center text-xs border border-gray-200 rounded px-1 py-0.5"
                    />
                    <button
                      className="text-xs text-gray-400 hover:text-gray-600 px-1"
                      onClick={() => setCurrentPdfPage(p => p + 1)}
                    >→</button>
                    <button
                      className="text-xs text-gray-400 hover:text-red-400 ml-1"
                      onClick={() => setShowPdfPanel(false)}
                      title="隱藏 PDF 面板"
                    >✕</button>
                  </div>
                </div>
                <div className="flex-1 overflow-hidden">
                  <iframe
                    src={`${pdfUrl}#page=${currentPdfPage}`}
                    className="w-full h-full"
                    style={{ minHeight: 'calc(100vh - 220px)' }}
                    title="PDF 預覽"
                  />
                </div>
              </div>
            )}
            {/* 左側面板收起時的展開按鈕 */}
            {(!showPdfPanel || !pdfUrl) && (
              <div className="flex-shrink-0">
                {pdfUrl ? (
                  <button
                    className="h-full w-8 flex items-center justify-center bg-white border border-gray-200 rounded-xl text-gray-400 hover:text-indigo-600 hover:border-indigo-300 text-xs"
                    onClick={() => setShowPdfPanel(true)}
                    title="展開 PDF 面板"
                  >
                    <span style={{ writingMode: 'vertical-rl' }}>PDF 對照</span>
                  </button>
                ) : null}
              </div>
            )}
            {/* 右側：知識點列表 */}
            <div className="flex-1 min-w-0">
            {/* 工具列 */}
            <div className="flex items-center gap-2 mb-4">
              <Select
                value={lessonSelectedChapterId?.toString() || "all"}
                onValueChange={(v) => setLessonSelectedChapterId(v === "all" ? undefined : parseInt(v))}
              >
                <SelectTrigger className="w-52 h-9">
                  <SelectValue placeholder="全部章節" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部章節</SelectItem>
                  {(chapters || []).map((ch: any) => (
                    <SelectItem key={ch.id} value={String(ch.id)}>
                      第 {ch.chapterNumber} 章：{ch.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="text-xs text-gray-400">共 {lessonPointsList.length} 個知識點</span>
              {(() => {
                const publishedPoints = lessonPointsList.filter((lp: any) => lp.isPublished && lp.publishedAt);
                if (publishedPoints.length === 0) return null;
                const latestPublishedAt = publishedPoints.reduce((latest: any, lp: any) => {
                  return !latest || lp.publishedAt > latest.publishedAt ? lp : latest;
                }, null)?.publishedAt;
                if (!latestPublishedAt) return null;
                const displayTime = new Date(latestPublishedAt + 'Z').toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
                return (
                  <span className="text-xs text-green-600 bg-green-50 px-2 py-0.5 rounded-full">
                    最後發布：{displayTime}
                  </span>
                );
              })()}
              <div className="ml-auto flex gap-2">
                <Button
                  variant="outline" size="sm"
                  onClick={() => { setBatchGenResult(null); setShowBatchGenDialog(true); }}
                  className="border-purple-300 text-purple-700 hover:bg-purple-50"
                  disabled={batchGenerateMutation.isPending}
                >
                  {batchGenerateMutation.isPending ? (
                    <><Loader2 className="w-4 h-4 mr-1 animate-spin" />批次生成中...</>
                  ) : (
                    <><Sparkles className="w-4 h-4 mr-1" />全書批次生成</>
                  )}
                </Button>
                <Button
                  variant="outline" size="sm"
                  onClick={() => setShowLessonGenDialog(true)}
                  className="border-indigo-300 text-indigo-700 hover:bg-indigo-50"
                  disabled={generateLessonsMutation.isPending}
                >
                  {generateLessonsMutation.isPending ? (
                    <><Loader2 className="w-4 h-4 mr-1 animate-spin" />AI 生成中...</>
                  ) : (
                    <><Sparkles className="w-4 h-4 mr-1" />AI 一鍵生成知識點</>
                  )}
                </Button>
                <Button size="sm" onClick={() => openCreateLesson()}>
                  <Plus className="w-4 h-4 mr-1" />手動新增
                </Button>
                {lessonPointsList.length > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-green-300 text-green-700 hover:bg-green-50"
                    onClick={() => {
                      const chId = lessonSelectedChapterId || (chapters?.[0]?.id ?? 0);
                      if (!chId) return;
                      if (confirm(`確定發布所有 ${lessonPointsList.length} 個知識點？發布後學生即可看到引導式學習。`))
                        publishChapterMutation.mutate({ chapterId: chId, publish: true });
                    }}
                    disabled={publishChapterMutation.isPending}
                  >
                    {publishChapterMutation.isPending ? (
                      <><Loader2 className="w-4 h-4 mr-1 animate-spin" />發布中...</>
                    ) : (
                      <>✅ 發布此章節</>
                    )}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  className="border-emerald-400 text-emerald-700 hover:bg-emerald-50 font-medium"
                  onClick={() => {
                    if (confirm(`確定將此書本「全部章節」的知識點全部發布？發布後學生即可看到所有引導式學習。`))
                      publishAllMutation.mutate({ bookId, publish: true });
                  }}
                  disabled={publishAllMutation.isPending}
                >
                  {publishAllMutation.isPending ? (
                    <><Loader2 className="w-4 h-4 mr-1 animate-spin" />全書發布中...</>
                  ) : (
                    <>✅✅ 全書一鍵發布</>
                  )}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="border-orange-300 text-orange-600 hover:bg-orange-50 text-xs"
                  title="清空管理員自己的學習進度，方便測試學生視角"
                  onClick={() => {
                    const scope = lessonSelectedChapterId ? '此章節' : '整本書';
                    if (confirm(`確定清空「${scope}」的學習進度？（只清空管理員自己的進度，不影響學生）`))
                      resetMyProgressMutation.mutate({
                        bookId,
                        chapterId: lessonSelectedChapterId,
                      });
                  }}
                  disabled={resetMyProgressMutation.isPending}
                >
                  {resetMyProgressMutation.isPending ? (
                    <><Loader2 className="w-3 h-3 mr-1 animate-spin" />清空中...</>
                  ) : (
                    <>🔄 清空我的進度</>
                  )}
                </Button>
              </div>
            </div>

            {/* 知識點列表 */}
            {lessonPointsList.length === 0 ? (
              <div className="bg-white rounded-xl border border-gray-200 py-16 text-center text-gray-400">
                <BookMarked className="w-10 h-10 mx-auto mb-3 opacity-40" />
                <p>尚未建立引導式知識點</p>
                <p className="text-xs mt-1">點擊「AI 一鍵生成知識點」或「手動新增」開始備課</p>
              </div>
            ) : (
              <div className="space-y-3">
                {lessonPointsList.map((lp: any, idx: number) => (
                  <div key={lp.id} className={`bg-white rounded-xl border p-4 ${lp.isPublished ? "border-indigo-200" : "border-gray-200"}`}>
                    <div className="flex items-start gap-3">
                      <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5">
                        {idx + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-medium text-sm text-gray-800">{lp.explanation?.slice(0, 30) || "（未命名知識點）"}{lp.explanation?.length > 30 ? "..." : ""}</span>
                          {lp.isPublished ? (
                            <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full flex items-center gap-1">
                              已發布
                              {lp.publishedAt && (
                                <span className="text-green-500 font-normal">
                                  · {new Date(lp.publishedAt + 'Z').toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })}
                                </span>
                              )}
                            </span>
                          ) : (
                            <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full">草稿</span>
                          )}
                          {lp.imageUrl && (
                            <span className="text-xs bg-blue-100 text-blue-600 px-2 py-0.5 rounded-full flex items-center gap-1">
                              <ImageIcon className="w-3 h-3" />有圖片
                            </span>
                          )}
                          {lp.imageHint && !lp.imageUrl && (
                            <span className="text-xs bg-amber-100 text-amber-600 px-2 py-0.5 rounded-full">⚠️ 需要圖片</span>
                          )}
                          {lp.sourcePage > 0 && (
                            <button
                              onClick={() => { setCurrentPdfPage(lp.sourcePage); if (!showPdfPanel) setShowPdfPanel(true); }}
                              className="text-xs bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full hover:bg-indigo-200 transition-colors"
                              title="點擊跳轉到 PDF 對應頁"
                            >
                              📄 P.{lp.sourcePage}
                            </button>
                          )}
                          {lp.hint && (
                            <span className="text-xs bg-yellow-100 text-yellow-700 px-2 py-0.5 rounded-full" title={lp.hint}>
                              💡 暗示
                            </span>
                          )}
                        </div>
                        <p className="text-gray-600 text-sm line-clamp-2">{lp.explanation}</p>
                        {lp.question && (
                          <p className="text-indigo-700 text-sm mt-1 font-medium">❓ {lp.question}</p>
                        )}
                        {Array.isArray(lp.options) && lp.options.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {(lp.options as string[]).map((opt, i) => (
                              <span key={i} className={`text-xs px-2 py-0.5 rounded border ${i === lp.correctIndex ? "bg-green-100 text-green-700 border-green-300 font-medium" : opt.includes("不太懂") ? "bg-gray-100 text-gray-400 border-gray-200" : "bg-gray-50 text-gray-500 border-gray-200"}`}>
                                {opt.slice(0, 25)}{opt.length > 25 ? "..." : ""}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <Button
                          variant="ghost" size="sm"
                          className={`h-8 w-8 p-0 ${!lessonSelectedChapterId ? 'opacity-30 cursor-not-allowed' : ''}`}
                          title={!lessonSelectedChapterId ? '請先選擇章節才能編輯' : '編輯知識點'}
                          onClick={() => {
                            if (!lessonSelectedChapterId) {
                              toast.error('請先選擇章節才能編輯');
                              return;
                            }
                            navigate(`/admin/lesson-point-edit/${bookId}/${lp.id}`);
                          }}
                        >
                          <Pencil className="w-3.5 h-3.5 text-gray-500" />
                        </Button>
                        <Button
                          variant="ghost" size="sm"
                          className="h-8 w-8 p-0 text-red-400 hover:text-red-600"
                          onClick={() => { if (confirm("確定刪除此知識點？")) deleteLessonMutation.mutate({ id: lp.id }); }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            </div>
          </div>
        )}

        {/* ===== 單元互動 QA 分頁 ===== */}
        {activeTab === "qa" && (
          <div>

        {/* 章節篩選 */}
        <div className="bg-white rounded-xl border border-gray-200 p-4 mb-4 flex items-center gap-3">
          <span className="text-sm text-gray-600 whitespace-nowrap">篩選章節：</span>
          <Select
            value={selectedChapterId?.toString() || "all"}
            onValueChange={(v) => setSelectedChapterId(v === "all" ? undefined : parseInt(v))}
          >
            <SelectTrigger className="w-56 h-9">
              <SelectValue placeholder="全部章節" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部章節</SelectItem>
              {(chapters || []).map((ch: any) => (
                <SelectItem key={ch.id} value={String(ch.id)}>
                  第 {ch.chapterNumber} 章：{ch.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-xs text-gray-400 ml-auto">共 {qaList?.length || 0} 個項目</span>
        </div>

        {/* QA 列表 */}
        <div className="space-y-3">
          {!qaList?.length ? (
            <div className="bg-white rounded-xl border border-gray-200 py-16 text-center text-gray-400">
              <FileText className="w-10 h-10 mx-auto mb-3 opacity-40" />
              <p>尚未新增任何項目</p>
              <p className="text-xs mt-1">點擊「新增項目」開始備課</p>
            </div>
          ) : (
            qaList.map((qa: UnitQA) => {
              const typeInfo = QA_TYPE_LABELS[qa.qaType];
              const TypeIcon = typeInfo.icon;
              return (
                <div
                  key={qa.id}
                  className={`bg-white rounded-xl border p-4 ${qa.isActive ? "border-gray-200" : "border-gray-100 opacity-60"}`}
                >
                  <div className="flex items-start gap-3">
                    <GripVertical className="w-4 h-4 text-gray-300 mt-1 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-2 flex-wrap">
                        <Badge className={`text-xs ${typeInfo.color}`}>
                          <TypeIcon className="w-3 h-3 mr-1" />{typeInfo.label}
                        </Badge>
                        {qa.pageRef && (
                          <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
                            第 {qa.pageRef} 頁
                          </span>
                        )}
                        {qa.caseLabel && (
                          <span className="text-xs bg-purple-100 text-purple-600 px-2 py-0.5 rounded-full">
                            {qa.caseLabel}
                          </span>
                        )}
                        {!qa.isActive && (
                          <span className="text-xs bg-gray-100 text-gray-400 px-2 py-0.5 rounded-full">已隱藏</span>
                        )}
                      </div>
                      <p className="text-gray-800 text-sm leading-relaxed line-clamp-2">{qa.displayText}</p>
                      {qa.qaType === "question" && qa.questionText && (
                        <p className="text-blue-700 text-sm mt-1 font-medium">❓ {qa.questionText}</p>
                      )}
                      {qa.qaType === "question" && qa.options && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {(qa.options as Option[]).map((opt) => (
                            <span
                              key={opt.label}
                              className={`text-xs px-2 py-0.5 rounded border ${opt.label === qa.correctAnswer ? "bg-green-100 text-green-700 border-green-300 font-medium" : "bg-gray-50 text-gray-600 border-gray-200"}`}
                            >
                              {opt.label}. {opt.text.slice(0, 20)}{opt.text.length > 20 ? "..." : ""}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => openEdit(qa)}>
                        <Pencil className="w-3.5 h-3.5 text-gray-500" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0 text-red-400 hover:text-red-600"
                        onClick={() => {
                          if (confirm("確定刪除此項目？")) deleteMutation.mutate({ id: qa.id });
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
          </div>
        )}
      </div>

      {/* 引導式知識點編輯 Dialog */}
      <Dialog open={showLessonEditor} onOpenChange={setShowLessonEditor}>
        <DialogContent
          className="!max-w-none !w-screen !h-screen !max-h-screen !rounded-none !border-0 p-0 overflow-hidden flex flex-col top-0 left-0 !translate-x-0 !translate-y-0"
          showCloseButton={false}
        >
          {/* 標題列 */}
          <div className="flex items-center justify-between px-5 py-3 border-b border-gray-100 flex-shrink-0">
            <div className="flex items-center gap-2">
              <BookMarked className="w-5 h-5 text-indigo-600" />
              <span className="font-semibold text-gray-800">{editingLesson ? "編輯知識點" : "新增知識點"}</span>
            </div>
          </div>
          {/* 左右分割內容 */}
          <div className="flex flex-1 overflow-hidden">
            {/* 左側：PDF 預覽 */}
            {pdfUrl ? (
              <div className="w-1/2 flex flex-col border-r border-gray-200 bg-gray-50">
                <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-200 bg-white flex-shrink-0">
                  <span className="text-xs font-medium text-gray-600">📄 PDF 對照</span>
                  <span className="text-xs text-indigo-500 bg-indigo-50 px-2 py-0.5 rounded-full">📸 截圖後按 Ctrl+V 貼上</span>
                  <div className="flex items-center gap-1 ml-auto">
                    <button className="text-xs text-gray-400 hover:text-gray-600 px-1" onClick={() => setCurrentPdfPage(p => Math.max(1, p - 1))}>←</button>
                    <input
                      type="number" min={1}
                      value={currentPdfPage}
                      onChange={e => setCurrentPdfPage(Math.max(1, parseInt(e.target.value) || 1))}
                      className="w-14 text-center text-xs border border-gray-200 rounded px-1 py-0.5"
                    />
                    <button className="text-xs text-gray-400 hover:text-gray-600 px-1" onClick={() => setCurrentPdfPage(p => p + 1)}>→</button>
                  </div>
                </div>
                <div className="flex-1 overflow-hidden">
                  <iframe
                    src={`${pdfUrl}#page=${currentPdfPage}`}
                    className="w-full h-full"
                    style={{ minHeight: '100%' }}
                    title="PDF 預覽"
                  />
                </div>
              </div>
            ) : (
              <div className="w-1/2 flex items-center justify-center border-r border-gray-200 bg-gray-50 text-gray-400 text-sm">
                <div className="text-center">
                  <div className="text-3xl mb-2">📄</div>
                  <p>此書本尚未設定 PDF</p>
                  <p className="text-xs mt-1">可在「書本設定」中上傳 PDF</p>
                </div>
              </div>
            )}
            {/* 右側：編輯表單 */}
            <div className="w-1/2 flex flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="space-y-4">
            {/* 章節選擇 */}
            {!editingLesson && (
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1.5 block">所屬章節 <span className="text-red-500">*</span></label>
                <Select
                  value={lessonSelectedChapterId?.toString() || ""}
                  onValueChange={(v) => setLessonSelectedChapterId(parseInt(v))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="請選擇章節" />
                  </SelectTrigger>
                  <SelectContent>
                    {(chapters || []).map((ch: any) => (
                      <SelectItem key={ch.id} value={String(ch.id)}>
                        第 {ch.chapterNumber} 章：{ch.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* 圖片上傳 */}
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                圖片 <span className="text-gray-400 font-normal">（選填，適合圖表多的科目）</span>
              </label>
              {lessonImagePreview ? (
                <div className="relative">
                  <img src={lessonImagePreview} alt="預覽" className="w-full max-h-48 object-contain rounded-lg border border-gray-200" />
                  <button
                    onClick={() => { setLessonImagePreview(""); setLessonForm(f => ({ ...f, imageUrl: "" })); }}
                    className="absolute top-2 right-2 bg-red-500 text-white rounded-full w-6 h-6 flex items-center justify-center hover:bg-red-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center w-full h-24 border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:border-indigo-400 hover:bg-indigo-50 transition-colors">
                  {isUploadingLessonImage ? (
                    <><Loader2 className="w-5 h-5 animate-spin text-indigo-500 mb-1" /><span className="text-xs text-gray-500">上傳中...</span></>
                  ) : (
                    <><Upload className="w-5 h-5 text-gray-400 mb-1" /><span className="text-xs text-gray-500">點擊上傳圖表截圖</span></>
                  )}
                  <input type="file" accept="image/*" className="hidden" onChange={handleLessonImageSelect} />
                </label>
              )}
              <div className="mt-2">
                <Input
                  placeholder="圖片說明提示（選填，例如：第三章供需曲線圖）"
                  value={lessonForm.imageHint}
                  onChange={e => setLessonForm(f => ({ ...f, imageHint: e.target.value }))}
                />
              </div>
            </div>

            {/* 家教口吻講解 */}
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                家教口吻講解 <span className="text-red-500">*</span>
                <span className="text-gray-400 font-normal ml-1">（2～4 句，口語化說明重點）</span>
              </label>
              <Textarea
                placeholder="例如：成本原則說明資產要用當初買的時候花的錢來記，不是現在的市值。舉個例子：你 10 年前買了辦公室花了 500 萬，現在漲到 1000 萬，帳上還是記 500 萬，這樣才客觀可查。"
                value={lessonForm.explanation}
                onChange={e => setLessonForm(f => ({ ...f, explanation: e.target.value }))}
                rows={4}
              />
            </div>

            {/* 引導問題 */}
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                引導問題 <span className="text-red-500">*</span>
                <span className="text-gray-400 font-normal ml-1">（「你覺得...」語氣）</span>
              </label>
              <Input
                placeholder="例如：那你覺得，為什麼會計要用當初買的成本來記，而不是現在的市值呢？"
                value={lessonForm.question}
                onChange={e => setLessonForm(f => ({ ...f, question: e.target.value }))}
              />
            </div>

            {/* 選項設計 */}
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                選項設計 <span className="text-red-500">*</span>
                <span className="text-gray-400 font-normal ml-1">（點擊字母設定正確答案）</span>
              </label>
              <div className="space-y-2">
                {(["A", "B", "C", "D"] as const).map((key) => (
                  <div key={key} className="flex items-center gap-2">
                    <button
                      onClick={() => setLessonForm(f => ({ ...f, correctOption: key }))}
                      className={`w-8 h-8 rounded-full border-2 flex items-center justify-center text-sm font-bold flex-shrink-0 transition-colors ${lessonForm.correctOption === key ? "bg-green-500 border-green-500 text-white" : "border-gray-300 text-gray-500 hover:border-green-400"}`}
                    >
                      {key}
                    </button>
                    <Input
                      placeholder={`選項 ${key} 的內容`}
                      value={lessonForm[`option${key}` as keyof typeof lessonForm] as string}
                      onChange={e => setLessonForm(f => ({ ...f, [`option${key}`]: e.target.value }))}
                      className={lessonForm.correctOption === key ? "border-green-300 bg-green-50" : ""}
                    />
                  </div>
                ))}
              </div>
              <p className="text-xs text-gray-400 mt-1">系統會自動加入「我還不懂，再解釋一次」選項</p>
            </div>

            {/* 暗示提示 (hint) */}
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                暗示提示 <span className="text-gray-400 font-normal">（選填，答錯時顯示給學生的暗示，不直接給答案）</span>
              </label>
              <Input
                placeholder="例如：提示一下，想想「客觀」是什麼意思？為什麼会計要用「成本」而不是「市値」來記載？"
                value={lessonForm.hint}
                onChange={e => setLessonForm(f => ({ ...f, hint: e.target.value }))}
              />
            </div>

            {/* 來源頁數 + 排序 + 發布 */}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                  📄 PDF 來源頁數
                </label>
                <Input
                  type="number"
                  min={1}
                  placeholder="頁碼"
                  value={lessonForm.sourcePage || ""}
                  onChange={e => setLessonForm(f => ({ ...f, sourcePage: parseInt(e.target.value) || 0 }))}
                />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1.5 block">排序數字（小的在前）</label>
                <Input
                  type="number"
                  value={lessonForm.sortOrder}
                  onChange={e => setLessonForm(f => ({ ...f, sortOrder: parseInt(e.target.value) || 0 }))}
                />
              </div>
              <div className="flex items-end">
                <button
                  onClick={() => setLessonForm(f => ({ ...f, isPublished: !f.isPublished }))}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg border text-sm transition-colors ${lessonForm.isPublished ? "border-green-300 bg-green-50 text-green-700" : "border-gray-200 bg-gray-50 text-gray-500"}`}
                >
                  {lessonForm.isPublished ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  {lessonForm.isPublished ? "已發布" : "草稿"}
                </button>
              </div>
            </div>
          </div>
              </div>
              {/* 底部按鈕列 */}
              <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-gray-100 flex-shrink-0">
                <Button variant="outline" onClick={() => setShowLessonEditor(false)}>取消</Button>
                <Button
                  onClick={handleSaveLesson}
                  disabled={createLessonMutation.isPending || updateLessonMutation.isPending}
                  className="bg-indigo-600 hover:bg-indigo-700"
                >
                  {editingLesson ? "儲存修改" : "新增知識點"}
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* AI 生成知識點 Dialog */}
      <Dialog open={showLessonGenDialog} onOpenChange={setShowLessonGenDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-indigo-600" />
              AI 一鍵生成引導式知識點
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {/* AI 生成中進度動畫 */}
            {generateLessonsMutation.isPending && (
              <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-6 flex flex-col items-center gap-3">
                <div className="relative w-16 h-16">
                  <div className="w-16 h-16 rounded-full border-4 border-indigo-200 border-t-indigo-600 animate-spin" />
                  <Sparkles className="w-6 h-6 text-indigo-600 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
                </div>
                <div className="text-center">
                  <p className="text-sm font-semibold text-indigo-700">AI 正在分析課本內容...</p>
                  <p className="text-xs text-indigo-500 mt-1">生成 {lessonGenCount} 個知識點，請勿關閉此視窗</p>
                </div>
                <div className="flex gap-1.5">
                  {[0,1,2].map(i => (
                    <div key={i} className="w-2 h-2 rounded-full bg-indigo-400 animate-bounce" style={{ animationDelay: `${i * 0.2}s` }} />
                  ))}
                </div>
              </div>
            )}
            {!generateLessonsMutation.isPending && <>
              <p className="text-sm text-gray-600">
                AI 將分析
                {lessonSelectedChapterId
                  ? `所選章節`
                  : `所有章節`
                }
                的課本內容，自動生成：
              </p>
              <ul className="text-sm text-gray-700 space-y-1 pl-4 list-disc">
                <li>知識點標題</li>
                <li>家教口吻講解（2～4 句）</li>
                <li>引導式問題（「你覺得...」語氣）</li>
                <li>A/B/C/D 四個選項 + 正確答案</li>
                <li>標記需要圖片的知識點（⚠️）</li>
              </ul>
              <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-3 text-xs text-indigo-700">
                💡 生成後可逐段微調文字，或上傳圖片補充圖表說明
              </div>
              {/* 數量控制 */}
              <div>
                <label className="text-sm font-medium text-gray-700 mb-2 block">
                  生成數量
                  <span className="ml-2 text-indigo-600 font-bold text-base">{lessonGenCount} 個</span>
                  <span className="text-gray-400 font-normal ml-1">（1 – 20）</span>
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={1}
                    max={20}
                    step={1}
                    value={lessonGenCount}
                    onChange={e => setLessonGenCount(parseInt(e.target.value))}
                    className="flex-1 accent-indigo-600"
                  />
                  <div className="flex gap-1">
                    {[3, 5, 8, 10].map(n => (
                      <button
                        key={n}
                        onClick={() => setLessonGenCount(n)}
                        className={`px-2 py-1 rounded text-xs font-medium border transition-colors ${
                          lessonGenCount === n
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white text-gray-600 border-gray-300 hover:border-indigo-400'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-xs text-gray-400 mt-1">建議：3–5 個（精簡）、8–10 個（完整章節）、20 個（詳細備課）</p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="lessonReplaceExisting"
                  checked={lessonGenReplaceExisting}
                  onChange={e => setLessonGenReplaceExisting(e.target.checked)}
                  className="rounded"
                />
                <label htmlFor="lessonReplaceExisting" className="text-sm text-gray-600 cursor-pointer">
                  清除現有知識點，重新生成
                </label>
              </div>
            </>
            }
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowLessonGenDialog(false)}>取消</Button>
            <Button
              onClick={() => generateLessonsMutation.mutate({
                bookId,
                chapterId: lessonSelectedChapterId ?? (chapters?.[0]?.id ?? 0),
                count: lessonGenCount,
                replaceExisting: lessonGenReplaceExisting
              })}
              disabled={generateLessonsMutation.isPending}
              className="bg-indigo-600 hover:bg-indigo-700"
            >
              {generateLessonsMutation.isPending ? (
                <><Loader2 className="w-4 h-4 mr-1 animate-spin" />AI 生成中...</>
              ) : (
                <><Sparkles className="w-4 h-4 mr-1" />開始生成</>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 全書批次生成 Dialog */}
      <Dialog open={showBatchGenDialog} onOpenChange={(open) => { if (!batchGenerateMutation.isPending) setShowBatchGenDialog(open); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-purple-600" />
              全書批次生成知識點
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {!batchGenResult ? (
              <>
                <p className="text-sm text-gray-600">
                  AI 將自動為此書本的 <span className="font-semibold text-purple-700">{(chapters || []).length} 個章節</span>逐一生成引導式知識點。
                </p>
                {/* 數量控制 */}
                <div>
                  <label className="text-sm font-medium text-gray-700 mb-2 block">
                    每章節生成數量
                    <span className="ml-2 text-purple-600 font-bold text-base">{batchGenCount} 個</span>
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="range" min={1} max={20} step={1}
                      value={batchGenCount}
                      onChange={e => setBatchGenCount(parseInt(e.target.value))}
                      className="flex-1 accent-purple-600"
                    />
                    <div className="flex gap-1">
                      {[3, 5, 8, 10].map(n => (
                        <button key={n} onClick={() => setBatchGenCount(n)}
                          className={`px-2 py-1 rounded text-xs font-medium border transition-colors ${
                            batchGenCount === n ? 'bg-purple-600 text-white border-purple-600' : 'bg-white text-gray-600 border-gray-300 hover:border-purple-400'
                          }`}>{n}</button>
                      ))}
                    </div>
                  </div>
                  <p className="text-xs text-gray-400 mt-1">預計共生成 <span className="text-purple-600 font-medium">{(chapters || []).length * batchGenCount} 個</span>知識點</p>
                </div>
                {/* 跳過選項 */}
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <input type="checkbox" id="batchSkipExisting"
                      checked={batchGenSkipExisting}
                      onChange={e => { setBatchGenSkipExisting(e.target.checked); if (e.target.checked) setBatchGenReplaceExisting(false); }}
                      className="rounded" />
                    <label htmlFor="batchSkipExisting" className="text-sm text-gray-600 cursor-pointer">
                      跳過已有知識點的章節（建議勾選）
                    </label>
                  </div>
                  <div className="flex items-center gap-2">
                    <input type="checkbox" id="batchReplaceExisting"
                      checked={batchGenReplaceExisting}
                      onChange={e => { setBatchGenReplaceExisting(e.target.checked); if (e.target.checked) setBatchGenSkipExisting(false); }}
                      className="rounded" />
                    <label htmlFor="batchReplaceExisting" className="text-sm text-red-600 cursor-pointer">
                      清除所有章節的現有知識點，全部重新生成（不可復原）
                    </label>
                  </div>
                </div>
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-700">
                  ⚠️ 批次生成會逐章節呼叫 AI，章節越多時間越長。{(chapters || []).length} 個章節約需 {Math.ceil((chapters || []).length * 5)} 秒。
                </div>
              </>
            ) : (
              /* 生成結果 */
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="bg-green-50 rounded-lg p-3">
                    <div className="text-2xl font-bold text-green-600">{batchGenResult.totalGenerated}</div>
                    <div className="text-xs text-green-700">已生成知識點</div>
                  </div>
                  <div className="bg-gray-50 rounded-lg p-3">
                    <div className="text-2xl font-bold text-gray-500">{batchGenResult.totalSkipped}</div>
                    <div className="text-xs text-gray-600">跳過章節</div>
                  </div>
                  <div className="bg-red-50 rounded-lg p-3">
                    <div className="text-2xl font-bold text-red-500">{batchGenResult.totalErrors}</div>
                    <div className="text-xs text-red-600">失敗章節</div>
                  </div>
                </div>
                <div className="max-h-48 overflow-y-auto space-y-1">
                  {batchGenResult.results.map((r: any) => (
                    <div key={r.chapterId} className="flex items-center gap-2 text-sm py-1 border-b border-gray-100">
                      <span className={`w-5 h-5 rounded-full flex items-center justify-center text-xs flex-shrink-0 ${
                        r.error ? 'bg-red-100 text-red-600' : r.skipped ? 'bg-gray-100 text-gray-500' : 'bg-green-100 text-green-600'
                      }`}>
                        {r.error ? '✕' : r.skipped ? '−' : '✓'}
                      </span>
                      <span className="flex-1 truncate text-gray-700">{r.chapterTitle}</span>
                      <span className="text-xs text-gray-400 flex-shrink-0">
                        {r.error ? r.error : r.skipped ? '跳過' : `+${r.generated} 個`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            {!batchGenResult ? (
              <>
                <Button variant="outline" onClick={() => setShowBatchGenDialog(false)} disabled={batchGenerateMutation.isPending}>取消</Button>
                <Button
                  onClick={() => batchGenerateMutation.mutate({ bookId, count: batchGenCount, replaceExisting: batchGenReplaceExisting, skipExisting: batchGenSkipExisting })}
                  disabled={batchGenerateMutation.isPending}
                  className="bg-purple-600 hover:bg-purple-700"
                >
                  {batchGenerateMutation.isPending ? (
                    <><Loader2 className="w-4 h-4 mr-1 animate-spin" />生成中，請勿關閉...</>
                  ) : (
                    <><Sparkles className="w-4 h-4 mr-1" />開始全書生成</>
                  )}
                </Button>
              </>
            ) : (
              <Button onClick={() => setShowBatchGenDialog(false)} className="bg-purple-600 hover:bg-purple-700">完成</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 截圖貼上選擇視窗 */}
      <Dialog open={showScreenshotDialog} onOpenChange={(open) => { if (!isGeneratingFromScreenshot) setShowScreenshotDialog(open); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Camera className="w-5 h-5 text-indigo-600" />
              截圖已貼上！請選擇操作
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {/* 截圖預覽 */}
            {screenshotBase64 && (
              <div className="border border-gray-200 rounded-lg overflow-hidden bg-gray-50">
                <img src={screenshotBase64} alt="截圖預覽" className="w-full max-h-64 object-contain" />
              </div>
            )}
            {/* 圖片重點觀念說明 */}
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                📝 圖片重點觀念說明（選填，AI 生成時會參考）
              </label>
              <textarea
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-indigo-300"
                rows={3}
                placeholder="例如：這張圖表說明了會計的三大功能，重點在記錄、分類、報告三個面向"
                value={screenshotHint}
                onChange={e => setScreenshotHint(e.target.value)}
                disabled={isGeneratingFromScreenshot}
              />
            </div>
            {/* 選擇操作 */}
            <div className="grid grid-cols-1 gap-3">
              {/* 選項 1：用截圖 AI 生成新知識點 */}
              <button
                onClick={handleGenerateFromScreenshot}
                disabled={isGeneratingFromScreenshot || !lessonSelectedChapterId}
                className="flex items-start gap-3 p-4 border-2 border-indigo-200 rounded-xl hover:border-indigo-400 hover:bg-indigo-50 transition-colors text-left disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center flex-shrink-0">
                  {isGeneratingFromScreenshot ? <Loader2 className="w-5 h-5 text-indigo-600 animate-spin" /> : <Sparkles className="w-5 h-5 text-indigo-600" />}
                </div>
                <div>
                  <p className="font-semibold text-gray-800">用截圖 AI 生成新知識點</p>
                  <p className="text-sm text-gray-500 mt-0.5">AI 將分析截圖內容，自動生成一個完整知識點（講解 + 問題 + 選項）</p>
                  {!lessonSelectedChapterId && <p className="text-xs text-red-500 mt-1">❗ 請先選擇章節才能使用此功能</p>}
                </div>
              </button>
              {/* 選項 2：貼入現有知識點圖片 */}
              <div className="border-2 border-gray-200 rounded-xl p-4">
                <div className="flex items-start gap-3 mb-3">
                  <div className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0">
                    <ImageIcon className="w-5 h-5 text-gray-600" />
                  </div>
                  <div>
                    <p className="font-semibold text-gray-800">貼入現有知識點的圖片</p>
                    <p className="text-sm text-gray-500 mt-0.5">選擇要更新圖片的知識點</p>
                  </div>
                </div>
                <div className="max-h-48 overflow-y-auto space-y-2">
                  {lessonPointsList.slice(0, 20).map((lp: any) => (
                    <button
                      key={lp.id}
                      onClick={() => handlePasteToLesson(lp.id)}
                      disabled={isGeneratingFromScreenshot}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-100 hover:border-indigo-300 hover:bg-indigo-50 text-left text-sm transition-colors disabled:opacity-50"
                    >
                      <span className="text-gray-400 text-xs w-5 flex-shrink-0">{lp.sortOrder || ""}</span>
                      <span className="text-gray-700 truncate">{lp.explanation?.slice(0, 50) || "知識點"}</span>
                      {lp.imageUrl && <span className="text-xs text-green-600 flex-shrink-0">已有圖</span>}
                    </button>
                  ))}
                  {lessonPointsList.length === 0 && (
                    <p className="text-sm text-gray-400 text-center py-2">請先選擇章節以顯示知識點列表</p>
                  )}
                </div>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowScreenshotDialog(false)} disabled={isGeneratingFromScreenshot}>取消</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 編輯/新增 Dialog */}
      <Dialog open={showEditor} onOpenChange={setShowEditor}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingQA ? "編輯項目" : "新增項目"}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* 類型選擇 */}
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1.5 block">項目類型</label>
              <div className="flex gap-2">
                {(["case_study", "question", "notice"] as QAType[]).map((type) => {
                  const info = QA_TYPE_LABELS[type];
                  const Icon = info.icon;
                  return (
                    <button
                      key={type}
                      onClick={() => setForm(f => ({ ...f, qaType: type }))}
                      className={`flex-1 py-2 px-3 rounded-lg border text-sm font-medium transition-colors flex items-center justify-center gap-1.5 ${form.qaType === type ? info.color + " border-current" : "border-gray-200 text-gray-500 hover:border-gray-300"}`}
                    >
                      <Icon className="w-4 h-4" />{info.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 頁碼 + 案例標籤 */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                  參考頁碼 <span className="text-gray-400 font-normal">（選填）</span>
                </label>
                <Input
                  type="number"
                  placeholder="例如：35"
                  value={form.pageRef}
                  onChange={e => setForm(f => ({ ...f, pageRef: e.target.value }))}
                />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                  案例標籤 <span className="text-gray-400 font-normal">（選填）</span>
                </label>
                <Input
                  placeholder="例如：案例一"
                  value={form.caseLabel}
                  onChange={e => setForm(f => ({ ...f, caseLabel: e.target.value }))}
                />
              </div>
            </div>

            {/* 顯示文字 */}
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                顯示文字 <span className="text-red-500">*</span>
                <span className="text-gray-400 font-normal ml-1">（學生看到的內容，可省略部分以「⋯⋯（省略）⋯⋯」表示）</span>
              </label>
              <Textarea
                placeholder={form.qaType === "case_study"
                  ? "例如：請同學翻到第 35 頁，閱讀「案例一」。\n\n誠實信用原則，作為民法特別是債法中的最高指導原則⋯⋯（省略）⋯⋯對于指導民事審判實踐具有非常重要的作用。"
                  : form.qaType === "notice"
                  ? "例如：⚠️ 注意：以下概念是本章重點，請仔細閱讀。"
                  : "例如：請同學翻到第 35 頁，思考以下問題："}
                value={form.displayText}
                onChange={e => setForm(f => ({ ...f, displayText: e.target.value }))}
                rows={4}
              />
            </div>

            {/* 問答題專屬欄位 */}
            {form.qaType === "question" && (
              <>
                <div>
                  <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                    問題文字 <span className="text-red-500">*</span>
                  </label>
                  <Input
                    placeholder="例如：請問案例一中，XX 的行為屬於何種法律行為？"
                    value={form.questionText}
                    onChange={e => setForm(f => ({ ...f, questionText: e.target.value }))}
                  />
                </div>

                <div>
                  <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                    選項設計 <span className="text-red-500">*</span>
                    <span className="text-gray-400 font-normal ml-1">（綠色為正確答案）</span>
                  </label>
                  <div className="space-y-2">
                    {form.options.map((opt, idx) => (
                      <div key={opt.label} className="flex items-center gap-2">
                        <button
                          onClick={() => setForm(f => ({
                            ...f,
                            correctAnswer: opt.label,
                            options: f.options.map((o, i) => ({ ...o, isCorrect: i === idx })),
                          }))}
                          className={`w-8 h-8 rounded-full border-2 flex items-center justify-center text-sm font-bold flex-shrink-0 transition-colors ${opt.isCorrect ? "bg-green-500 border-green-500 text-white" : "border-gray-300 text-gray-500 hover:border-green-400"}`}
                        >
                          {opt.label}
                        </button>
                        <Input
                          placeholder={`選項 ${opt.label} 的內容`}
                          value={opt.text}
                          onChange={e => setForm(f => ({
                            ...f,
                            options: f.options.map((o, i) => i === idx ? { ...o, text: e.target.value } : o),
                          }))}
                          className={opt.isCorrect ? "border-green-300 bg-green-50" : ""}
                        />
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-gray-400 mt-1">點擊字母圓圈設定正確答案</p>
                </div>

                <div>
                  <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                    答案解析 <span className="text-gray-400 font-normal">（選填，學生答題後顯示）</span>
                  </label>
                  <Textarea
                    placeholder="解析說明，讓學生了解為什麼選這個答案"
                    value={form.explanation}
                    onChange={e => setForm(f => ({ ...f, explanation: e.target.value }))}
                    rows={3}
                  />
                </div>
              </>
            )}

            {/* 排序 */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1.5 block">排序數字（小的在前）</label>
                <Input
                  type="number"
                  value={form.sortOrder}
                  onChange={e => setForm(f => ({ ...f, sortOrder: parseInt(e.target.value) || 0 }))}
                />
              </div>
              <div className="flex items-end">
                <button
                  onClick={() => setForm(f => ({ ...f, isActive: !f.isActive }))}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg border text-sm transition-colors ${form.isActive ? "border-green-300 bg-green-50 text-green-700" : "border-gray-200 bg-gray-50 text-gray-500"}`}
                >
                  {form.isActive ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  {form.isActive ? "顯示中" : "已隱藏"}
                </button>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEditor(false)}>取消</Button>
            <Button onClick={handleSave} disabled={createMutation.isPending || updateMutation.isPending}>
              {editingQA ? "儲存修改" : "新增項目"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 書本設定 Dialog */}
      <Dialog open={showSettings} onOpenChange={setShowSettings}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              <Coins className="w-5 h-5 inline mr-2 text-yellow-500" />
              書本點數與挑戰設定
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="bg-blue-50 rounded-lg p-3 text-sm text-blue-700">
              點數僅限本書使用，不可跨書轉移
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1.5 block">購書驗證贈送點數</label>
                <Input
                  type="number"
                  min={0}
                  value={settingsForm.initialCredits}
                  onChange={e => setSettingsForm(f => ({ ...f, initialCredits: parseInt(e.target.value) || 0 }))}
                />
                <p className="text-xs text-gray-400 mt-1">驗證成功後一次性贈送</p>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1.5 block">每次驗證成功贈點</label>
                <Input
                  type="number"
                  min={0}
                  value={settingsForm.verifyBonusCredits}
                  onChange={e => setSettingsForm(f => ({ ...f, verifyBonusCredits: parseInt(e.target.value) || 0 }))}
                />
                <p className="text-xs text-gray-400 mt-1">章節切換驗證通過後贈送</p>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1.5 block">每次提問扣點</label>
                <Input
                  type="number"
                  min={0}
                  value={settingsForm.questionCost}
                  onChange={e => setSettingsForm(f => ({ ...f, questionCost: parseInt(e.target.value) || 0 }))}
                />
                <p className="text-xs text-gray-400 mt-1">單元完成後開放提問</p>
              </div>
            </div>

            <hr />

            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-medium text-gray-700">挑戰考題</span>
                <button
                  onClick={() => setSettingsForm(f => ({ ...f, challengeEnabled: !f.challengeEnabled }))}
                  className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${settingsForm.challengeEnabled ? "bg-green-100 text-green-700 border-green-300" : "bg-gray-100 text-gray-500 border-gray-200"}`}
                >
                  {settingsForm.challengeEnabled ? "已開啟" : "已關閉"}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sm font-medium text-gray-700 mb-1.5 block">挑戰題數</label>
                  <Input
                    type="number"
                    min={1}
                    max={50}
                    value={settingsForm.challengeQuestionCount}
                    onChange={e => setSettingsForm(f => ({ ...f, challengeQuestionCount: parseInt(e.target.value) || 5 }))}
                  />
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-700 mb-1.5 block">全對獎勵點數</label>
                  <Input
                    type="number"
                    min={0}
                    value={settingsForm.challengeRewardCredits}
                    onChange={e => setSettingsForm(f => ({ ...f, challengeRewardCredits: parseInt(e.target.value) || 0 }))}
                  />
                </div>
              </div>
            </div>

            <hr />

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-700">章節切換驗證</p>
                <p className="text-xs text-gray-400">每日第一次切換章節需驗證</p>
              </div>
              <button
                onClick={() => setSettingsForm(f => ({ ...f, chapterVerifyEnabled: !f.chapterVerifyEnabled }))}
                className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${settingsForm.chapterVerifyEnabled ? "bg-green-100 text-green-700 border-green-300" : "bg-gray-100 text-gray-500 border-gray-200"}`}
              >
                {settingsForm.chapterVerifyEnabled ? "已開啟" : "已關閉"}
              </button>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowSettings(false)}>取消</Button>
            <Button onClick={handleSaveSettings} disabled={updateSettingsMutation.isPending}>
              儲存設定
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* AI 自動備課對話框 */}
      <Dialog open={showAutoGenDialog} onOpenChange={setShowAutoGenDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-purple-600" />
              AI 自動備課
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-sm text-gray-600">
              AI 將自動分析書本內容，為
              {selectedChapterId
                ? `所選章節`
                : `所有章節`
              }
              生成：
            </p>
            <ul className="text-sm text-gray-700 space-y-1 pl-4 list-disc">
              <li>案例說明卡片（請翻到第X頁閱讀...）</li>
              <li>互動問答題（選項為原文亂序排列，必須翻書才能選對）</li>
              <li>單元學習完成提示</li>
            </ul>
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-700">
              ⚠️ 每個章節會呼叫一次 AI，章節越多耗時越長。請耐心等待。
            </div>
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="replaceExisting"
                checked={autoGenReplaceExisting}
                onChange={e => setAutoGenReplaceExisting(e.target.checked)}
                className="rounded"
              />
              <label htmlFor="replaceExisting" className="text-sm text-gray-600 cursor-pointer">
                清除現有備課內容，重新生成
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAutoGenDialog(false)} disabled={autoGenMutation.isPending}>
              取消
            </Button>
            <Button
              onClick={() => autoGenMutation.mutate({ bookId, chapterId: selectedChapterId, replaceExisting: autoGenReplaceExisting })}
              disabled={autoGenMutation.isPending}
              className="bg-purple-600 hover:bg-purple-700"
            >
              {autoGenMutation.isPending ? (
                <><Loader2 className="w-4 h-4 mr-1 animate-spin" />AI 生成中...</>
              ) : (
                <><Sparkles className="w-4 h-4 mr-1" />開始自動備課</>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
