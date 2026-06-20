/**
 * 智能題庫管理後台
 * 功能：解題書上傳 → AI 場次偵測 → 題目拆解 → 審核
 */
import React, { useState, useRef, useEffect, useMemo, Suspense } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import {
  BookOpen,
  Upload,
  Plus,
  Trash2,
  Edit2,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Loader2,
  FileText,
  FileJson,
  Sparkles,
  CheckCircle,
  XCircle,
  AlertCircle,
  Search,
  ClipboardList,
  BookMarked,
  Scissors,
  Camera,
  ArrowRightLeft,
  GripVertical,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal } from "lucide-react";
import { AdminNavbar } from "@/components/AdminNavbar";
const PdfViewer = React.lazy(() => import("@/components/PdfViewer"));
import RichTextEditor from "@/components/RichTextEditor";

// ===== 型別 =====
type ViewMode = "list" | "detail" | "sessions" | "questions";

type LocalSmartSolveQuestion = {
  question_number?: number;
  questionNo?: number;
  question?: string;
  questionText?: string;
  options?: Record<string, unknown> | unknown[];
  answer?: string | number | null;
  correctAnswer?: string | null;
  explanation?: string | null;
  modelAnswer?: string | null;
  warnings?: string[];
  source_page?: number;
  source_page_start?: number;
  source_page_end?: number;
  pdfPage?: number | null;
  source_label?: string;
  sourceLabel?: string;
  source_tag?: string;
  sourceTag?: string;
  question_type?: string;
  questionType?: string;
  raw_text?: string;
};

function extractLocalSmartSolveQuestions(payload: unknown): LocalSmartSolveQuestion[] {
  if (Array.isArray(payload)) return payload as LocalSmartSolveQuestion[];
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    if (Array.isArray(record.questions)) return record.questions as LocalSmartSolveQuestion[];
    if (Array.isArray(record.items)) return record.items as LocalSmartSolveQuestion[];
  }
  return [];
}

function countLocalOptions(options: LocalSmartSolveQuestion["options"]): number {
  if (Array.isArray(options)) return options.filter(Boolean).length;
  if (!options || typeof options !== "object") return 0;
  return ["A", "B", "C", "D"].filter((key) => Boolean((options as Record<string, unknown>)[key])).length;
}

// ===== 一鍵排版工具函式 =====
// 修正 PDF 提取的圓圈符號數字，並在標題前自動斷行
// 輸入可以是 HTML 或純文字，回傳 HTML 格式
function formatLegalHtml(html: string): string {
  if (!html) return html;

  // 1. 將 HTML 轉成純文字（保留換行結構）
  let text = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<li[^>]*>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"');

  // 2. 修正圓圈符號數字（PDF 圖形化數字轉為一般數字）
  const circleMap: Record<string, string> = {
    '①': '1.', '②': '2.', '③': '3.', '④': '4.', '⑤': '5.',
    '⑥': '6.', '⑦': '7.', '⑧': '8.', '⑨': '9.', '⑩': '10.',
    '❶': '1.', '❷': '2.', '❸': '3.', '❹': '4.', '❺': '5.',
    '❻': '6.', '❼': '7.', '❽': '8.', '❾': '9.', '❿': '10.',
    '㊀': '一、', '㊁': '二、', '㊂': '三、', '㊃': '四、', '㊄': '五、',
  };
  // 修正 ⊖⊗⊕⊙ 符號 → 1. 2. 3. 4.
  text = text.split('⊖').join('1.');
  text = text.split('⊗').join('2.');
  text = text.split('⊕').join('3.');
  text = text.split('⊙').join('4.');
  // 修正其他圓圈數字
  Object.entries(circleMap).forEach(([sym, rep]) => {
    text = text.split(sym).join(rep);
  });

  // 3. 在標題前自動插入空行
  // 《》 標題
  text = text.replace(/(\n)(《[\s\S]{1,20}?》)/g, '\n\n$2');
  // 一、二、三、 大綱標題
  text = text.replace(/(\n)([一二三四五六七八九十百]+、)/g, '\n\n$2');
  // （一）（二） 小標題
  text = text.replace(/(\n)(（[一二三四五六七八九十]+）)/g, '\n\n$2');

  // 4. 清理多餘空行
  text = text.replace(/\n{3,}/g, '\n\n').trim();

  // 5. 轉回 HTML：每段落用 <p> 包裹
  const html_result = text
    .split('\n\n')
    .map(para => {
      const lines = para.split('\n').filter(l => l.trim());
      if (lines.length === 0) return '';
      return '<p>' + lines.join('<br>') + '</p>';
    })
    .filter(Boolean)
    .join('');

  return html_result || html;
}

// ===== 狀態 badge =====
function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
    pending: { label: "待處理", variant: "secondary" },
    detecting: { label: "偵測中", variant: "default" },
    extracting: { label: "拆解中", variant: "default" },
    ready: { label: "就緒", variant: "outline" },
    failed: { label: "失敗", variant: "destructive" },
  };
  const info = map[status] ?? { label: status, variant: "secondary" };
  return <Badge variant={info.variant}>{info.label}</Badge>;
}

// ===== 主頁面 =====
export default function AdminSmartSolve() {
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [selectedBookId, setSelectedBookId] = useState<number | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);
  const [showUploadDialog, setShowUploadDialog] = useState(false);
  const [showImportJsonDialog, setShowImportJsonDialog] = useState(false);
  const [showAddSessionDialog, setShowAddSessionDialog] = useState(false);
  const [showAddQuestionDialog, setShowAddQuestionDialog] = useState(false);
  const [showJsonImportDialog, setShowJsonImportDialog] = useState(false);
  const [deleteBookId, setDeleteBookId] = useState<number | null>(null);
  const [deleteSessionId, setDeleteSessionId] = useState<number | null>(null);
  const [deleteQuestionId, setDeleteQuestionId] = useState<number | null>(null);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<Set<number>>(new Set());
  const [batchDeleteQConfirmOpen, setBatchDeleteQConfirmOpen] = useState(false);
  const [editQuestion, setEditQuestion] = useState<any | null>(null);
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfPageTs, setPdfPageTs] = useState(0); // 強制跳頁用時間戳
  // 跳頁函數：即使頁碼相同也強制跳頁
  const jumpToPdfPage = (page: number) => { setPdfPage(page); setPdfPageTs(Date.now()); };
  const [showPdf, setShowPdf] = useState(false);
  // 題型篩選（questions viewMode）
  const [questionTypeFilter, setQuestionTypeFilter] = useState<"all" | "multiple_choice" | "essay">("all");
  // 缺漏篩選
  const [missingFilter, setMissingFilter] = useState<"none" | "no_answer" | "no_explanation" | "incomplete_options" | "duplicate" | "ai_answered" | "ai_explained">("none");
  // 行內編輯（分割畫面）
  const [inlineEditId, setInlineEditId] = useState<number | null>(null);
  const [inlineEditData, setInlineEditData] = useState<any>(null);
  // OCR 截圖辨識
  const [ocrTarget, setOcrTarget] = useState<string | null>(null); // 目標欄位
  const [ocrPreviewImg, setOcrPreviewImg] = useState<string | null>(null); // 截圖預覽
  const ocrPasteRef = useRef<HTMLDivElement>(null);
  // 各欄位 RichTextEditor 的 insertHtml 函數 ref（OCR 直接插入 HTML 用）
  const insertHtmlRefQuestion = useRef<((html: string) => void) | null>(null);
  const insertHtmlRefExplanation = useRef<((html: string) => void) | null>(null);
  const insertHtmlRefModelAnswer = useRef<((html: string) => void) | null>(null);
  const [ocrModeDialog, setOcrModeDialog] = useState<string | null>(null); // 辨識方式選擇對話框（欄位名）
  const [ocrImgPasteDialog, setOcrImgPasteDialog] = useState<string | null>(null); // 截圖貼上對話框（欄位名）
  // 貼上截圖後選擇：插入圖片 or 辨識文字
  const [pasteChoiceDialog, setPasteChoiceDialog] = useState<{ field: string; base64: string } | null>(null);
  // 移動題目到其他場次
  const [moveQuestionId, setMoveQuestionId] = useState<number | null>(null);
  const [moveToSessionId, setMoveToSessionId] = useState<string>("");
  // 解題書資訊編輯 Dialog
  const [showEditBookDialog, setShowEditBookDialog] = useState(false);
  const [editBookTitle, setEditBookTitle] = useState("");
  const [editBookYear, setEditBookYear] = useState("");
  const [editBookAuthor, setEditBookAuthor] = useState("");

  // 拆解題型設定 Dialog
  const [showExtractTypeDialog, setShowExtractTypeDialog] = useState(false);
  const [extractTypeTarget, setExtractTypeTarget] = useState<'single' | 'batch'>('single');
  const [extractTargetSessionId, setExtractTargetSessionId] = useState<number | null>(null);
  const [extractTypeHint, setExtractTypeHint] = useState<'auto' | 'multiple_choice_only' | 'essay_only' | 'mixed'>('essay_only');

  // 批次拆解狀態
  const [batchExtracting, setBatchExtracting] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null);
  // 勾選場次（用於批次拆解）
  const [checkedSessionIds, setCheckedSessionIds] = useState<Set<number>>(new Set());
  // 切換單一場次勾選
  const toggleSession = (id: number) => {
    setCheckedSessionIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  // 全選 / 取消全選（選所有場次，包含已拆解的）
  const toggleSelectAll = () => {
    if (!bookDetail) return;
    const allIds = bookDetail.sessions.map(s => s.id);
    const allChecked = allIds.length > 0 && allIds.every(id => checkedSessionIds.has(id));
    if (allChecked) {
      setCheckedSessionIds(new Set());
    } else {
      setCheckedSessionIds(new Set(allIds));
    }
  };

  // 書本列表
  const { data: books, refetch: refetchBooks, isLoading: booksLoading } = trpc.smartSolveAdmin.list.useQuery();

  // 書本詳情
  const { data: bookDetail, refetch: refetchDetail, isLoading: detailLoading } = trpc.smartSolveAdmin.getById.useQuery(
    { id: selectedBookId! },
    { enabled: !!selectedBookId }
  );

  // 場次題目
  const { data: sessionQuestions, refetch: refetchQuestions, isLoading: questionsLoading } = trpc.smartSolveAdmin.getSessionQuestions.useQuery(
    { sessionId: selectedSessionId ?? -1 },
    { enabled: !!selectedSessionId && selectedSessionId > 0 }
  );

  // 可關聯的教科書列表
  const { data: smartBooks } = trpc.smartSolveAdmin.listSmartBooks.useQuery();

  // 解題書的多對多關聯教科書
  const { data: bookRelations, refetch: refetchRelations } = trpc.smartSolveAdmin.getBookRelations.useQuery(
    { solveBookId: selectedBookId! },
    { enabled: !!selectedBookId }
  );
  const addBookRelation = trpc.smartSolveAdmin.addBookRelation.useMutation({
    onSuccess: () => { refetchRelations(); toast.success("關聯已新增"); },
    onError: (e) => toast.error(e.message),
  });
  const removeBookRelation = trpc.smartSolveAdmin.removeBookRelation.useMutation({
    onSuccess: () => { refetchRelations(); toast.success("關聯已移除"); },
    onError: (e) => toast.error(e.message),
  });

  // 輪詢處理狀態
  const { data: bookStatus } = trpc.smartSolveAdmin.getStatus.useQuery(
    { id: selectedBookId! },
    {
      enabled: !!selectedBookId && ["detecting", "extracting"].includes(bookDetail?.book?.processingStatus ?? ""),
      refetchInterval: 3000,
    }
  );

  // 當狀態變為 ready 時重新取得詳情
  useEffect(() => {
    if (bookStatus?.processingStatus === "ready" || bookStatus?.processingStatus === "failed") {
      refetchDetail();
    }
  }, [bookStatus?.processingStatus]);

  // Mutations
  const detectSessions = trpc.smartSolveAdmin.detectSessions.useMutation({
    onSuccess: () => { toast.success("AI 場次偵測已開始"); refetchDetail(); },
    onError: (e) => toast.error(e.message),
  });
  const extractQuestions = trpc.smartSolveAdmin.extractQuestions.useMutation({
    onSuccess: () => {
      toast.success("AI 題目拆解已開始");
      // 延遲刷新題目列表，同時刷新場次狀態（題目數量）
      setTimeout(() => { refetchQuestions(); refetchDetail(); }, 5000);
    },
    onError: (e) => toast.error(e.message),
  });
  const preGenerateExplanations = trpc.smartSolveStudent.preGenerateExplanations.useMutation({
    onSuccess: (res) => {
      toast.success(`批次預生成詳解完成！生成 ${res.generated} 題，跳過 ${res.skipped ?? 0} 題，失敗 ${res.failed} 題`);
      refetchQuestions();
    },
    onError: (e) => toast.error(e.message),
  });
  // 批次依序拆解勾選的場次（跳過已有題目的場次）
  const handleBatchExtract = async (typeHint?: 'auto' | 'multiple_choice_only' | 'essay_only' | 'mixed') => {
    if (!bookDetail || bookDetail.sessions.length === 0) return;
    // 若有勾選，只拆解勾選的；否則拆解所有未拆解的
    const toExtract = checkedSessionIds.size > 0
      ? bookDetail.sessions.filter(s => checkedSessionIds.has(s.id))
      : bookDetail.sessions.filter(s => (s.questionCount ?? 0) === 0);
    if (toExtract.length === 0) {
      toast.info("所有場次都已拆解完畢，無需重新拆解。若要強制重拆，請手動勾選場次。");
      return;
    }
    setBatchExtracting(true);
    setBatchProgress({ current: 0, total: toExtract.length });
    let successCount = 0;
    let failCount = 0;
    for (let i = 0; i < toExtract.length; i++) {
      setBatchProgress({ current: i + 1, total: toExtract.length });
      try {
        await extractQuestions.mutateAsync({ sessionId: toExtract[i].id, questionTypeHint: typeHint });
        successCount++;
      } catch (e: any) {
        failCount++;
        console.error(`批次拆解第 ${i + 1} 個場次失敗:`, e);
      }
      // 每個場次之間稍作間隔，避免伺服器過載
      if (i < toExtract.length - 1) {
        await new Promise(r => setTimeout(r, 800));
      }
    }
    setBatchExtracting(false);
    setBatchProgress(null);
    setCheckedSessionIds(new Set());
    if (failCount === 0) {
      toast.success(`批次拆解完成！已送出 ${successCount} 個場次的拆解任務，請稍候 AI 完成處理。`);
    } else {
      toast.warning(`批次拆解完成：${successCount} 個成功，${failCount} 個失敗。`);
    }
    // 延遲刷新場次列表，確保題目數量更新
    setTimeout(() => { refetchDetail(); refetchQuestions(); }, 5000);
  };
  const reorderBooks = trpc.smartSolveAdmin.reorderBooks.useMutation({
    onSuccess: () => { refetchBooks(); },
    onError: (e) => toast.error(e.message),
  });

  const moveBook = (bookId: number, direction: 'up' | 'down') => {
    if (!books) return;
    // 先依目前排序（sortOrder asc, id asc）建立有序陣列
    const sorted = [...books].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id - b.id);
    const idx = sorted.findIndex(b => b.id === bookId);
    if (direction === 'up' && idx <= 0) return;
    if (direction === 'down' && idx >= sorted.length - 1) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    // 先給每本書一個唯一的 sortOrder（0, 1, 2, ...），再 swap
    const newOrder = sorted.map((b, i) => ({ id: b.id, sortOrder: i }));
    const tmp = newOrder[idx].sortOrder;
    newOrder[idx].sortOrder = newOrder[swapIdx].sortOrder;
    newOrder[swapIdx].sortOrder = tmp;
    reorderBooks.mutate(newOrder);
  };

  const deleteBook = trpc.smartSolveAdmin.deleteBook.useMutation({
    onSuccess: () => { toast.success("已刪除"); refetchBooks(); setViewMode("list"); setSelectedBookId(null); },
    onError: (e) => toast.error(e.message),
  });
  const deleteSession = trpc.smartSolveAdmin.deleteSession.useMutation({
    onSuccess: () => { toast.success("場次已刪除"); refetchDetail(); },
    onError: (e) => toast.error(e.message),
  });
  const [showBatchDeleteConfirm, setShowBatchDeleteConfirm] = useState(false);
  const batchDeleteSessions = trpc.smartSolveAdmin.batchDeleteSessions.useMutation({
    onSuccess: (data) => {
      toast.success(`已刪除 ${data.deleted} 個場次`);
      setCheckedSessionIds(new Set());
      refetchDetail();
    },
    onError: (e) => toast.error(e.message),
  });
  const deleteQuestion = trpc.smartSolveAdmin.deleteQuestion.useMutation({
    onSuccess: () => { toast.success("題目已刪除"); refetchQuestions(); },
    onError: (e) => toast.error(e.message),
  });
  const batchDeleteQuestions = trpc.smartSolveAdmin.batchDeleteQuestions.useMutation({
    onSuccess: (data) => { toast.success(`已刪除 ${data.deletedCount} 題`); setSelectedQuestionIds(new Set()); setBatchDeleteQConfirmOpen(false); refetchQuestions(); },
    onError: (e) => toast.error(e.message),
  });
  const updateBook = trpc.smartSolveAdmin.updateBook.useMutation({
    onSuccess: () => { toast.success("已更新"); refetchDetail(); refetchBooks(); },
    onError: (e) => toast.error(e.message),
  });
  const parseQuestionSource = trpc.smartSolveAdmin.parseQuestionSource.useMutation({
    onSuccess: (data, vars) => {
      if (data.sourceTag) {
        toast.success(`來源解析完成：${data.sourceTag}`);
      } else {
        toast.info("未在題目中找到來源標記");
      }
      refetchQuestions();
    },
    onError: (e) => toast.error(e.message),
  });

  // 截圖解析來源（貼上截圖 → AI Vision → 更新 sourceTag）
  const [sourceImgTargetId, setSourceImgTargetId] = useState<number | null>(null);
  const [sourceImgDialogId, setSourceImgDialogId] = useState<number | null>(null); // 小對話框目標題目 ID
  const parseSourceFromImage = trpc.smartSolveAdmin.parseSourceFromImage.useMutation({
    onSuccess: (data) => {
      if (data.sourceTag) {
        toast.success(`來源解析完成：${data.sourceTag}`);
      } else {
        toast.info("圖片中未找到來源標記");
      }
      setSourceImgTargetId(null);
      refetchQuestions();
    },
    onError: (e) => { toast.error(e.message); setSourceImgTargetId(null); },
  });

  const handleSourceImagePaste = (questionId: number, e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        e.preventDefault();
        const file = item.getAsFile();
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          const base64 = ev.target?.result as string;
          setSourceImgTargetId(questionId);
          parseSourceFromImage.mutate({ questionId, imageBase64: base64 });
        };
        reader.readAsDataURL(file);
        return;
      }
    }
  };

  const imageOcr = trpc.smartSolveAdmin.imageOcr.useMutation({
    onSuccess: (data) => {
      if (ocrTarget && data.text) {
        if ((data as any).isHtml) {
          // HTML 格式：直接呼叫 editor 的 insertContent，不經過 state
          const insertFn = ocrTarget === "questionText" ? insertHtmlRefQuestion.current
            : ocrTarget === "explanation" ? insertHtmlRefExplanation.current
            : ocrTarget === "modelAnswer" ? insertHtmlRefModelAnswer.current
            : null;
          if (insertFn) {
            insertFn(data.text);
            toast.success("OCR 辨識完成！排版已保留。");
          } else {
            // fallback: 更新 state
            setInlineEditData((d: any) => ({ ...d, [ocrTarget]: (d[ocrTarget] ?? "") + data.text }));
            toast.success("OCR 辨識完成。");
          }
        } else {
          // 純文字模式：更新 state
          setInlineEditData((d: any) => {
            const prev = d[ocrTarget] ?? "";
            const separator = prev.trim() ? "\n" : "";
            return { ...d, [ocrTarget]: prev + separator + data.text };
          });
          toast.success("OCR 辨識完成。");
        }
      }
      setOcrTarget(null);
      setOcrPreviewImg(null);
    },
    onError: (e) => { toast.error(e.message); setOcrTarget(null); setOcrPreviewImg(null); },
  });

  const handleOcrPaste = (fieldKey: string, e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        e.preventDefault();
        const file = item.getAsFile();
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          const base64 = ev.target?.result as string;
          // 彈出選擇對話框：插入圖片 or 辨識文字
          setPasteChoiceDialog({ field: fieldKey, base64 });
        };
        reader.readAsDataURL(file);
        return;
      }
    }
  };

  const updateQuestion = trpc.smartSolveAdmin.updateQuestion.useMutation({
    onSuccess: () => { toast.success("題目已更新"); refetchQuestions(); setEditQuestion(null); setInlineEditId(null); setInlineEditData(null); },
    onError: (e) => toast.error(e.message),
  });
  const moveQuestion = trpc.smartSolveAdmin.updateQuestion.useMutation({
    onSuccess: () => { toast.success("題目已移動到其他場次"); refetchQuestions(); setMoveQuestionId(null); setMoveToSessionId(""); },
    onError: (e) => toast.error(e.message),
  });
  const batchReclassify = trpc.smartSolveAdmin.batchReclassify.useMutation({
    onSuccess: (data) => { toast.success(`批次重新分類完成！共將 ${data.updated} 題改為申論題`); refetchQuestions(); },
    onError: (e) => toast.error(e.message),
  });
  const batchDeduplicateQuestions = trpc.smartSolveAdmin.batchDeduplicateQuestions.useMutation({
    onSuccess: (data) => { toast.success(`去重完成！共刪除 ${data.deleted} 題重複題目`); refetchQuestions(); setMissingFilter('none'); },
    onError: (e) => toast.error(e.message),
  });
  const [aiAnsweringId, setAiAnsweringId] = useState<number | null>(null);
  const aiAnswerQuestion = trpc.smartSolveAdmin.aiAnswerQuestion.useMutation({
    onSuccess: (data, vars) => {
      toast.success('單題 AI 解答完成！');
      refetchQuestions();
      // 將結果填入行內編輯
      if (inlineEditId === vars.questionId) {
        setInlineEditData((d: any) => ({ ...d, ...data }));
      }
      setAiAnsweringId(null);
    },
    onError: (e) => { toast.error(e.message); setAiAnsweringId(null); },
  });
  const batchAiAnswer = trpc.smartSolveAdmin.batchAiAnswer.useMutation({
    onSuccess: (data) => { toast.success(`批次 AI 解答完成！共完成 ${data.answered}/${data.total} 題`); refetchQuestions(); },
    onError: (e) => toast.error(e.message),
  });
  const [aiExplainingId, setAiExplainingId] = useState<number | null>(null);
  const aiExplainQuestion = trpc.smartSolveAdmin.aiExplainQuestion.useMutation({
    onSuccess: (data, vars) => {
      toast.success('單題 AI 解析完成！');
      refetchQuestions();
      if (inlineEditId === vars.questionId) {
        setInlineEditData((d: any) => ({ ...d, explanation: data.explanation }));
      }
      setAiExplainingId(null);
    },
    onError: (e) => { toast.error(e.message); setAiExplainingId(null); },
  });
  const batchAiExplain = trpc.smartSolveAdmin.batchAiExplain.useMutation({
    onSuccess: (data) => { toast.success(`批次 AI 解析完成！共完成 ${data.explained}/${data.total} 題`); refetchQuestions(); },
    onError: (e) => toast.error(e.message),
  });
  const batchFormatQuestions = trpc.smartSolveAdmin.batchFormatQuestions.useMutation({
    onSuccess: (data) => { toast.success(`全部排版完成！共更新 ${data.updated}/${data.total} 題`); refetchQuestions(); },
    onError: (e) => toast.error(e.message),
  });
  const batchReplaceText = trpc.smartSolveAdmin.batchReplaceText.useMutation({
    onSuccess: (data) => { toast.success(`搜尋取代完成！共更新 ${data.updated}/${data.total} 題`); refetchQuestions(); setShowReplaceDialog(false); },
    onError: (e) => toast.error(e.message),
  });
  // 搜尋取代 Dialog 狀態
  const [showReplaceDialog, setShowReplaceDialog] = useState(false);

  // ===== 全自動批次辨識狀態 =====
  const [showAutoBatchDialog, setShowAutoBatchDialog] = useState(false);
  const [autoBatchStartPage, setAutoBatchStartPage] = useState(1);
  const [autoBatchEndPage, setAutoBatchEndPage] = useState(20);
  const [autoBatchBatchSize, setAutoBatchBatchSize] = useState(15);
  const [autoBatchRunning, setAutoBatchRunning] = useState(false);
  const [autoBatchResults, setAutoBatchResults] = useState<Array<{ batchIndex: number; startPage: number; endPage: number; savedCount: number; error?: string }> | null>(null);
  const autoBatchVisionRecognize = trpc.smartSolveAdmin.autoBatchVisionRecognize.useMutation({
    onSuccess: (data) => {
      setAutoBatchResults(data.batchResults);
      setAutoBatchRunning(false);
      refetchQuestions();
      toast.success(`全自動辨識完成！共存入 ${data.totalSaved} 題`);
    },
    onError: (e) => {
      setAutoBatchRunning(false);
      toast.error(`全自動辨識失敗: ${e.message}`);
    },
  });
  const [replaceSearch, setReplaceSearch] = useState('');
  const [replaceWith, setReplaceWith] = useState('');
  const [replaceFields, setReplaceFields] = useState<string[]>(['questionText', 'modelAnswer', 'practicalNote']);

  // ===== 偵測前設定 Dialog =====
  const [showDetectSettingsDialog, setShowDetectSettingsDialog] = useState(false);
  const [detectSessionMode, setDetectSessionMode] = useState<'auto'|'chapter'|'exam_year'|'topic'>('auto');
  const [detectQuestionTypeHint, setDetectQuestionTypeHint] = useState<'multiple_choice_only'|'essay_only'|'mixed'|'auto'>('auto');
  const [detectHasAnswer, setDetectHasAnswer] = useState(true);
  const [detectHasExplanation, setDetectHasExplanation] = useState(true);
  const [detectSourceCategory, setDetectSourceCategory] = useState<'university_exam'|'national_exam'|'mixed'|'unknown'>('unknown');
  const [detectDecomposeNotes, setDetectDecomposeNotes] = useState("解析標籤名稱:計算過程");

  // 預覽目錄文字
  const [showTocDialog, setShowTocDialog] = useState(false);
  const [tocPreviewData, setTocPreviewData] = useState<{ totalPages: number; tocText: string; regexMatchCount: number; regexMatches: Array<{ title: string; startPage: number }> } | null>(null);
  const getTocPreview = trpc.smartSolveAdmin.getTocPreview.useMutation({
    onSuccess: (data) => { setTocPreviewData(data); setShowTocDialog(true); },
    onError: (e) => toast.error(e.message),
  });

  // ===== 截圖框選辨識狀態 =====
  const [cropMode, setCropMode] = useState(false); // 是否處於截圖框選模式
  const [cropRect, setCropRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [cropImageDataUrl, setCropImageDataUrl] = useState<string | null>(null); // 截圖後的圖片
  const [showCropVisionDialog, setShowCropVisionDialog] = useState(false);
  const [cropVisionResults, setCropVisionResults] = useState<any[] | null>(null);
  const [cropVisionChecked, setCropVisionChecked] = useState<Set<number>>(new Set());
  const [cropVisionSaving, setCropVisionSaving] = useState(false);
  const pdfContainerRef = useRef<HTMLDivElement>(null); // PDF 左側容器
  const cropStartRef = useRef<{ x: number; y: number } | null>(null);
  const [cropDragging, setCropDragging] = useState(false);
  const [cropDragRect, setCropDragRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  const cropVisionRecognize = trpc.smartSolveAdmin.visionRecognize.useMutation({
    onSuccess: (data) => {
      setCropVisionResults(data.questions);
      setCropVisionChecked(new Set(data.questions.map((_: any, i: number) => i)));
      toast.success(`截圖辨識完成！共找到 ${data.questions.length} 題`);
    },
    onError: (e) => toast.error(`辨識失敗: ${e.message}`),
  });

  // 截圖區域並送出 Vision 辨識
  const handleCropAndRecognize = async () => {
    if (!cropImageDataUrl || !selectedSessionId || !bookDetail?.book?.id) return;
    // 將 dataUrl 轉為 base64
    const base64 = cropImageDataUrl.split(",")[1];
    cropVisionRecognize.mutate({
      solveBookId: bookDetail.book.id,
      sessionId: selectedSessionId,
      startPage: pdfPage,
      endPage: pdfPage,
      questionType: "auto",
      cropImageBase64: base64,
    });
  };

  // 儲入截圖辨識結果
  const handleSaveCropVisionResults = async () => {
    if (!cropVisionResults || !selectedSessionId) return;
    setCropVisionSaving(true);
    const toSave = cropVisionResults.filter((_: any, i: number) => cropVisionChecked.has(i));
    let saved = 0; let failed = 0;
    for (const q of toSave) {
      try {
        await addQuestion.mutateAsync({
          sessionId: selectedSessionId,
          questionType: (q.questionType === "essay" ? "essay" : "multiple_choice") as "multiple_choice" | "essay",
          questionText: q.questionText ?? "",
          optionA: q.optionA || null, optionB: q.optionB || null,
          optionC: q.optionC || null, optionD: q.optionD || null,
          correctAnswer: q.correctAnswer || null,
          explanation: q.explanation || null,
          modelAnswer: q.modelAnswer || null,
          pdfPage: q.pdfPage || pdfPage,
        });
        saved++;
      } catch { failed++; }
    }
    setCropVisionSaving(false);
    if (failed === 0) toast.success(`已存入 ${saved} 題題目`);
    else toast.warning(`存入完成：${saved} 題成功，${failed} 題失敗`);
    refetchQuestions(); refetchDetail();
    setShowCropVisionDialog(false); setCropVisionResults(null); setCropImageDataUrl(null); setCropMode(false);
  };

  // AI 視覺辨識狀態
  const [showVisionDialog, setShowVisionDialog] = useState(false);
  const [visionStartPage, setVisionStartPage] = useState<number>(1);
  const [visionEndPage, setVisionEndPage] = useState<number>(5);
  const [visionQuestionType, setVisionQuestionType] = useState<"multiple_choice" | "essay" | "auto">("auto");
  const [visionResults, setVisionResults] = useState<any[] | null>(null);
  const [visionSaving, setVisionSaving] = useState(false);
  // 辨識結果中勾選要存入的題目
  const [visionChecked, setVisionChecked] = useState<Set<number>>(new Set());

  const visionRecognize = trpc.smartSolveAdmin.visionRecognize.useMutation({
    onSuccess: (data) => {
      setVisionResults(data.questions);
      // 預設全選
      setVisionChecked(new Set(data.questions.map((_: any, i: number) => i)));
      toast.success(`辨識完成！共找到 ${data.questions.length} 題`);
    },
    onError: (e) => toast.error(`辨識失敗: ${e.message}`),
  });

  const addQuestion = trpc.smartSolveAdmin.addQuestion.useMutation({
    onError: (e) => toast.error(e.message),
  });

  // 將勾選的辨識結果存入資料庫
  const handleSaveVisionResults = async () => {
    if (!visionResults || !selectedSessionId) return;
    setVisionSaving(true);
    const toSave = visionResults.filter((_: any, i: number) => visionChecked.has(i));
    let saved = 0;
    let failed = 0;
    for (const q of toSave) {
      try {
        await addQuestion.mutateAsync({
          sessionId: selectedSessionId,
          questionType: (q.questionType === "essay" ? "essay" : "multiple_choice") as "multiple_choice" | "essay",
          questionText: q.questionText ?? "",
          optionA: q.optionA || null,
          optionB: q.optionB || null,
          optionC: q.optionC || null,
          optionD: q.optionD || null,
          correctAnswer: q.correctAnswer || null,
          explanation: q.explanation || null,
          modelAnswer: q.modelAnswer || null,
          pdfPage: q.pdfPage || null,
        });
        saved++;
      } catch {
        failed++;
      }
    }
    setVisionSaving(false);
    if (failed === 0) {
      toast.success(`已存入 ${saved} 題題目`);
    } else {
      toast.warning(`存入完成：${saved} 題成功，${failed} 題失敗`);
    }
    refetchQuestions();
    // 同步更新場次列表的題目數量（使場次狀態由「未拆解」變為「已拆解」）
    refetchDetail();
    setShowVisionDialog(false);
    setVisionResults(null);
  };

  const selectedSession = bookDetail?.sessions?.find(s => s.id === selectedSessionId);

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <AdminNavbar />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* 頂部麥包屑 */}
        <div className="border-b px-6 py-3 flex items-center gap-2 text-sm text-muted-foreground bg-background shrink-0 z-10">
          <button onClick={() => { setViewMode("list"); setSelectedBookId(null); setSelectedSessionId(null); }} className="hover:text-foreground transition-colors">
            智能題庫管理
          </button>
          {selectedBookId && bookDetail && (
            <>
              <ChevronRight className="w-4 h-4" />
              <button onClick={() => { setViewMode("detail"); setSelectedSessionId(null); }} className="hover:text-foreground transition-colors">
                {bookDetail.book.title}
              </button>
            </>
          )}
          {selectedSessionId && selectedSession && (
            <>
              <ChevronRight className="w-4 h-4" />
              <span className="text-foreground">{selectedSession.title}</span>
            </>
          )}
        </div>

        {/* ===== 題目管理（分割畫面）===== */}
        {viewMode === "questions" && selectedSessionId && (
          <div className="flex flex-1 overflow-hidden" style={{ minHeight: 0 }}>
            {/* 左側 PDF — 独立捲動 */}
            <div className="w-1/2 border-r flex flex-col overflow-hidden">
              <div className="px-4 py-2 border-b bg-muted/30 flex items-center justify-between shrink-0">
                <span className="text-sm font-medium text-muted-foreground">試題 PDF</span>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">PDF 頁 {selectedSession?.startPage ?? "?"} – {selectedSession?.endPage ?? "?"}</span>
                  <Button
                    size="sm"
                    variant={cropMode ? "default" : "outline"}
                    className={`h-6 px-2 text-xs ${cropMode ? "bg-orange-500 hover:bg-orange-600 text-white" : ""}`}
                    onClick={() => { setCropMode(v => !v); setCropDragRect(null); setCropImageDataUrl(null); }}
                    title="截圖框選辨識：開啟後在 PDF 上拖拉框選區域"
                  >
                    <Scissors className="w-3 h-3 mr-1" />{cropMode ? "截圖中...點此取消" : "截圖辨識"}
                  </Button>
                </div>
              </div>
              {cropMode && (
                <div className="px-4 py-1.5 bg-orange-50 dark:bg-orange-950/20 border-b border-orange-200 dark:border-orange-800 text-xs text-orange-700 dark:text-orange-400 shrink-0">
                  ✂️ 在 PDF 上拖拉框選要辨識的區域，鬆鼠後自動截圖送 AI 辨識
                </div>
              )}
              <div
                ref={pdfContainerRef}
                className="flex-1 overflow-auto relative"
                style={{ cursor: cropMode ? "crosshair" : "default" }}
                onMouseDown={cropMode ? (e) => {
                  const rect = pdfContainerRef.current?.getBoundingClientRect();
                  if (!rect) return;
                  const x = e.clientX - rect.left + (pdfContainerRef.current?.scrollLeft ?? 0);
                  const y = e.clientY - rect.top + (pdfContainerRef.current?.scrollTop ?? 0);
                  cropStartRef.current = { x, y };
                  setCropDragging(true);
                  setCropDragRect({ x, y, w: 0, h: 0 });
                  e.preventDefault();
                } : undefined}
                onMouseMove={(cropMode && cropDragging) ? (e) => {
                  const rect = pdfContainerRef.current?.getBoundingClientRect();
                  if (!rect || !cropStartRef.current) return;
                  const x = e.clientX - rect.left + (pdfContainerRef.current?.scrollLeft ?? 0);
                  const y = e.clientY - rect.top + (pdfContainerRef.current?.scrollTop ?? 0);
                  const sx = cropStartRef.current.x, sy = cropStartRef.current.y;
                  setCropDragRect({ x: Math.min(x, sx), y: Math.min(y, sy), w: Math.abs(x - sx), h: Math.abs(y - sy) });
                } : undefined}
                onMouseUp={(cropMode && cropDragging) ? (e) => {
                  setCropDragging(false);
                  if (!cropDragRect || cropDragRect.w < 20 || cropDragRect.h < 20) {
                    setCropDragRect(null); return;
                  }
                  const container = pdfContainerRef.current;
                  if (!container) return;
                  const canvas = container.querySelector("canvas") as HTMLCanvasElement | null;
                  if (!canvas) { toast.error("找不到 PDF 畫布，請稍後再試"); return; }
                  const canvasRect = canvas.getBoundingClientRect();
                  const containerRect = container.getBoundingClientRect();
                  const scaleX = canvas.width / canvasRect.width;
                  const scaleY = canvas.height / canvasRect.height;
                  const offsetX = canvasRect.left - containerRect.left + container.scrollLeft;
                  const offsetY = canvasRect.top - containerRect.top + container.scrollTop;
                  const cx = (cropDragRect.x - offsetX) * scaleX;
                  const cy = (cropDragRect.y - offsetY) * scaleY;
                  const cw = cropDragRect.w * scaleX;
                  const ch = cropDragRect.h * scaleY;
                  const tmpCanvas = document.createElement("canvas");
                  tmpCanvas.width = Math.max(1, cw);
                  tmpCanvas.height = Math.max(1, ch);
                  const ctx2d = tmpCanvas.getContext("2d");
                  if (ctx2d) {
                    ctx2d.drawImage(canvas, cx, cy, cw, ch, 0, 0, cw, ch);
                    const dataUrl = tmpCanvas.toDataURL("image/png");
                    setCropImageDataUrl(dataUrl);
                    setCropRect(cropDragRect);
                    setShowCropVisionDialog(true);
                  }
                  setCropDragRect(null);
                } : undefined}
              >
                {bookDetail?.book?.pdfUrl ? (
                  <Suspense fallback={<div className="flex items-center justify-center h-full"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>}>
                    <PdfViewer url={bookDetail.book.pdfUrl} height={0} externalPage={pdfPage} externalPageTs={pdfPageTs} onPageChange={setPdfPage} allowTextSelection={!cropMode} />
                  </Suspense>
                ) : (
                  <div className="flex items-center justify-center h-full text-muted-foreground text-sm">無 PDF</div>
                )}
                {cropMode && cropDragRect && cropDragRect.w > 5 && (
                  <div
                    style={{
                      position: "absolute",
                      left: cropDragRect.x,
                      top: cropDragRect.y,
                      width: cropDragRect.w,
                      height: cropDragRect.h,
                      border: "2px dashed #f97316",
                      background: "rgba(249,115,22,0.1)",
                      pointerEvents: "none",
                    }}
                  />
                )}
              </div>
            </div>
            {/* 右側題目列表 — 独立捲動 */}
            <div className="w-1/2 flex flex-col overflow-hidden">
              {/* 右側頂部工具列 */}
              <div className="px-4 py-2 border-b bg-muted/30 flex items-center justify-between shrink-0 gap-2">
                <div className="flex items-center gap-1 flex-wrap">
                  <button onClick={() => setQuestionTypeFilter("all")} className={`px-3 py-1 rounded text-xs font-medium transition-colors ${questionTypeFilter === "all" ? "bg-primary text-primary-foreground" : "hover:bg-muted text-muted-foreground"}`}>全部 ({sessionQuestions?.length ?? 0})</button>
                  <button onClick={() => setQuestionTypeFilter("multiple_choice")} className={`px-3 py-1 rounded text-xs font-medium transition-colors ${questionTypeFilter === "multiple_choice" ? "bg-blue-600 text-white" : "hover:bg-muted text-muted-foreground"}`}>選擇題 ({sessionQuestions?.filter(q => q.questionType === "multiple_choice").length ?? 0})</button>
                  <button onClick={() => setQuestionTypeFilter("essay")} className={`px-3 py-1 rounded text-xs font-medium transition-colors ${questionTypeFilter === "essay" ? "bg-orange-500 text-white" : "hover:bg-muted text-muted-foreground"}`}>申論題 ({sessionQuestions?.filter(q => q.questionType === "essay").length ?? 0})</button>
                  <div className="w-px h-4 bg-border mx-1" />
                  {/* 缺漏篩選 */}
                  <Select value={missingFilter} onValueChange={(v) => setMissingFilter(v as any)}>
                    <SelectTrigger className={`h-6 text-xs px-2 py-0 w-auto gap-1 ${missingFilter === 'ai_answered' ? 'border-yellow-400 text-yellow-700 bg-yellow-50' : missingFilter === 'ai_explained' ? 'border-green-400 text-green-700 bg-green-50' : missingFilter !== 'none' ? 'border-red-400 text-red-600 bg-red-50' : ''}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">缺漏篩選</SelectItem>
                      <SelectItem value="no_answer">無答案 ({sessionQuestions?.filter(q => {
                        if (q.questionType === 'essay') return !q.modelAnswer?.trim();
                        return !q.correctAnswer?.trim();
                      }).length ?? 0})</SelectItem>
                      <SelectItem value="no_explanation">無解析 ({sessionQuestions?.filter(q => q.questionType === 'multiple_choice' && !q.explanation?.trim()).length ?? 0})</SelectItem>
                      <SelectItem value="incomplete_options">選項不全 ({sessionQuestions?.filter(q => q.questionType === 'multiple_choice' && (!q.optionA?.trim() || !q.optionB?.trim() || !q.optionC?.trim() || !q.optionD?.trim())).length ?? 0})</SelectItem>
                      <SelectItem value="duplicate">重複題目 ({(() => {
                        if (!sessionQuestions) return 0;
                        const seen = new Map<string, number>();
                        sessionQuestions.forEach(q => {
                          const key = (q.questionText ?? '').replace(/<[^>]+>/g,'').trim().slice(0,50);
                          if (key) seen.set(key, (seen.get(key) ?? 0) + 1);
                        });
                        return sessionQuestions.filter(q => {
                          const key = (q.questionText ?? '').replace(/<[^>]+>/g,'').trim().slice(0,50);
                          return seen.get(key)! > 1;
                        }).length;
                      })()})</SelectItem>
                      <SelectItem value="ai_answered">AI解答 ({sessionQuestions?.filter(q => !!q.isAiAnswered).length ?? 0})</SelectItem>
                      <SelectItem value="ai_explained">AI解析 ({sessionQuestions?.filter(q => !!q.isAiExplained).length ?? 0})</SelectItem>
                    </SelectContent>
                  </Select>
                  {missingFilter !== 'none' && (
                    <button onClick={() => setMissingFilter('none')} className="text-xs text-red-500 hover:text-red-700 px-1">× 清除</button>
                  )}
                  {missingFilter === 'duplicate' && (
                    <Button
                      size="sm"
                      variant="destructive"
                      className="h-6 text-xs px-2 py-0"
                      onClick={() => {
                        if (!selectedSessionId) return;
                        if (!confirm('確定要一鍵去重？將保留每組重複題目中 ID 最小的，其餘全部刪除。')) return;
                        batchDeduplicateQuestions.mutate({ sessionId: selectedSessionId });
                      }}
                      disabled={batchDeduplicateQuestions.isPending}
                    >
                      {batchDeduplicateQuestions.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                      一鍵去重
                    </Button>
                  )}
                  {missingFilter === 'no_answer' && (
                    <Button
                      size="sm"
                      className="h-6 text-xs px-2 py-0 bg-purple-600 hover:bg-purple-700 text-white"
                      onClick={() => {
                        if (!selectedSessionId) return;
                        if (!confirm('AI 將自動對本場次所有無答案題目進行解答，確定執行？')) return;
                        batchAiAnswer.mutate({ sessionId: selectedSessionId });
                      }}
                      disabled={batchAiAnswer.isPending}
                    >
                      {batchAiAnswer.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                      一鍵 AI 解答
                    </Button>
                  )}
                  {missingFilter === 'no_explanation' && (
                    <Button
                      size="sm"
                      className="h-6 text-xs px-2 py-0 bg-green-600 hover:bg-green-700 text-white"
                      onClick={() => {
                        if (!selectedSessionId) return;
                        if (!confirm('AI 將自動對本場次所有無解析的選擇題進行解析，確定執行？')) return;
                        batchAiExplain.mutate({ sessionId: selectedSessionId });
                      }}
                      disabled={batchAiExplain.isPending}
                    >
                      {batchAiExplain.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                      一鍵 AI 解析
                    </Button>
                  )}
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Button variant="outline" size="sm" onClick={() => batchReclassify.mutate({ bookId: selectedBookId! })} disabled={batchReclassify.isPending} title="掃描整本書所有題目，將沒有選項的題目自動改為申論題">
                    {batchReclassify.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    <span className="ml-1 hidden sm:inline">批次重新分類</span>
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => extractQuestions.mutate({ sessionId: selectedSessionId })} disabled={extractQuestions.isPending}>
                    {extractQuestions.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span className="ml-1 hidden sm:inline">AI 重新拆解</span>
                  </Button>
                  {/* 預生成詳解按鈕：只生成尚未有 AI 解析的題目，不覆蓋已生成的 */}
                  {(() => {
                    const missingCount = sessionQuestions?.filter(q => !q.aiExplanation).length ?? 0;
                    return (
                      <Button
                        variant="outline" size="sm"
                        className="border-emerald-400 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/20"
                        onClick={() => {
                          if (missingCount === 0) {
                            toast.info('所有題目都已有 AI 解析，無需重新生成。');
                            return;
                          }
                          preGenerateExplanations.mutate({
                            sessionId: selectedSessionId!,
                            bookTitle: bookDetail?.book?.title ?? undefined,
                          });
                        }}
                        disabled={preGenerateExplanations.isPending}
                        title={`預先生成尚未有 AI 解析的 ${missingCount} 題（不覆蓋已生成的）`}
                      >
                        {preGenerateExplanations.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                        <span className="ml-1 hidden sm:inline">預生成詳解</span>
                        {missingCount > 0 && !preGenerateExplanations.isPending && (
                          <span className="ml-1 text-xs bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 px-1 py-0.5 rounded-full">{missingCount}</span>
                        )}
                      </Button>
                    );
                  })()}
                  <Button
                    variant="outline" size="sm"
                    className="border-purple-400 text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/20"
                    onClick={() => {
                      // 預充當前場次頁碼範圍
                      if (selectedSession) {
                        setVisionStartPage(selectedSession.startPage ?? 1);
                        setVisionEndPage(Math.min((selectedSession.startPage ?? 1) + 9, selectedSession.endPage ?? 9999));
                      }
                      setVisionResults(null);
                      setShowVisionDialog(true);
                    }}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span className="ml-1 hidden sm:inline">AI 視覺辨識</span>
                  </Button>
                  <Button size="sm" onClick={() => setShowAddQuestionDialog(true)}>
                    <Plus className="w-3.5 h-3.5" />
                    <span className="ml-1 hidden sm:inline">新增</span>
                  </Button>
                  {/* 全選按鈕 */}
                  {(sessionQuestions?.length ?? 0) > 0 && (
                    <Button
                      size="sm" variant="outline"
                      onClick={() => {
                        const allIds = (sessionQuestions ?? []).map(q => q.id);
                        if (selectedQuestionIds.size === allIds.length) {
                          setSelectedQuestionIds(new Set());
                        } else {
                          setSelectedQuestionIds(new Set(allIds));
                        }
                      }}
                    >
                      {selectedQuestionIds.size === (sessionQuestions?.length ?? 0) ? "取消全選" : "全選"}
                    </Button>
                  )}
                  {/* 更多操作下拉選單 */}
                  {selectedSessionId && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="sm" variant="outline" title="更多操作">
                          <MoreHorizontal className="w-3.5 h-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-44">
                        <DropdownMenuItem
                          onClick={() => batchFormatQuestions.mutate({ sessionId: selectedSessionId })}
                          disabled={batchFormatQuestions.isPending}
                        >
                          <span className="mr-2">✨</span>
                          {batchFormatQuestions.isPending ? '排版中...' : '全部排版'}
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setShowReplaceDialog(true)}>
                          <span className="mr-2">🔍</span>搜尋取代
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => {
                            if (selectedSession) {
                              setAutoBatchStartPage(selectedSession.startPage ?? 1);
                              setAutoBatchEndPage(selectedSession.endPage ?? 20);
                            }
                            setAutoBatchResults(null);
                            setShowAutoBatchDialog(true);
                          }}
                        >
                          <span className="mr-2">🤖</span>全自動辨識
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
              </div>
              {/* 批次操作列 */}
              {selectedQuestionIds.size > 0 && (
                <div className="flex items-center gap-3 px-3 py-2 bg-primary/5 border border-primary/20 rounded-lg mx-3 mb-2">
                  <span className="text-sm font-medium text-primary">已勾選 {selectedQuestionIds.size} 題</span>
                  <div className="flex gap-2 ml-auto">
                    <Button variant="destructive" size="sm" className="gap-1.5" onClick={() => setBatchDeleteQConfirmOpen(true)} disabled={batchDeleteQuestions.isPending}>
                      <Trash2 className="w-3.5 h-3.5" />刪除選取
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setSelectedQuestionIds(new Set())}>取消</Button>
                  </div>
                </div>
              )}
              {/* 題目列表 — 独立捲動 */}
              <div className="flex-1 overflow-y-auto min-h-0">
                {questionsLoading ? (
                  <div className="flex items-center justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
                ) : (sessionQuestions?.length ?? 0) === 0 ? (
                  <div className="text-center py-10 text-muted-foreground">
                    <Search className="w-10 h-10 mx-auto mb-2 opacity-30" />
                    <p className="text-sm">尚無題目，請使用「AI 重新拆解」或「新增題目」</p>
                  </div>
                ) : (
                  <div className="divide-y">
                    {(sessionQuestions ?? []).filter(q => {
                      // 題型篩選
                      if (questionTypeFilter !== 'all' && q.questionType !== questionTypeFilter) return false;
                      // 缺漏篩選
                      if (missingFilter === 'no_answer') {
                        if (q.questionType === 'essay') return !q.modelAnswer?.trim();
                        return !q.correctAnswer?.trim();
                      }
                      if (missingFilter === 'no_explanation') {
                        return q.questionType === 'multiple_choice' && !q.explanation?.trim();
                      }
                      if (missingFilter === 'incomplete_options') {
                        return q.questionType === 'multiple_choice' && (!q.optionA?.trim() || !q.optionB?.trim() || !q.optionC?.trim() || !q.optionD?.trim());
                      }
                      if (missingFilter === 'duplicate') {
                        const allQ = sessionQuestions ?? [];
                        const seen = new Map<string, number>();
                        allQ.forEach(qq => {
                          const key = (qq.questionText ?? '').replace(/<[^>]+>/g,'').trim().slice(0,50);
                          if (key) seen.set(key, (seen.get(key) ?? 0) + 1);
                        });
                        const key = (q.questionText ?? '').replace(/<[^>]+>/g,'').trim().slice(0,50);
                        return seen.get(key)! > 1;
                      }
                      if (missingFilter === 'ai_answered') return !!q.isAiAnswered;
                      if (missingFilter === 'ai_explained') return !!q.isAiExplained;
                      return true;
                    }).map((q, idx) => (
                      <div key={q.id} className={`p-3 ${inlineEditId === q.id ? "bg-blue-50 dark:bg-blue-950/20" : "hover:bg-muted/30"}`}>
                        {inlineEditId === q.id && inlineEditData ? (
                          /* 行內編輯模式 */
                          <div className="space-y-2">
                            <div className="flex items-center gap-2 mb-2">
                              <span className="text-xs font-medium text-muted-foreground">第 {q.questionNumber ?? idx + 1} 題</span>
                              <div className="flex gap-1">
                                <button onClick={() => setInlineEditData((d: any) => ({ ...d, questionType: "multiple_choice", modelAnswer: d.modelAnswer }))} className={`px-2 py-0.5 rounded text-xs font-medium border transition-colors ${inlineEditData.questionType === "multiple_choice" ? "bg-primary text-primary-foreground border-primary" : "border-border hover:border-primary/50"}`}>選擇題</button>
                                <button onClick={() => setInlineEditData((d: any) => ({
                                  ...d,
                                  questionType: "essay",
                                  // 切換到申論題時，若 modelAnswer 為空則自動將 explanation 內容複製過來
                                  modelAnswer: (d.modelAnswer?.trim()) ? d.modelAnswer : (d.explanation ?? ""),
                                }))} className={`px-2 py-0.5 rounded text-xs font-medium border transition-colors ${inlineEditData.questionType === "essay" ? "bg-orange-500 text-white border-orange-500" : "border-border hover:border-primary/50"}`}>申論題</button>
                              </div>
                              {inlineEditData.questionType !== q.questionType && <span className="text-xs text-orange-600">⚠️ 題型已變更</span>}
                            </div>
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <p className="text-xs text-muted-foreground">題目文字</p>
                                <div className="flex items-center gap-2">
                                  <button onClick={() => {
                                    const raw = inlineEditData.questionText ?? "";
                                    const formatted = formatLegalHtml(raw);
                                    setInlineEditData((d: any) => ({ ...d, questionText: formatted }));
                                    toast.success("題目文字已一鍵排版");
                                  }} className="text-xs text-green-600 hover:text-green-800 flex items-center gap-1">
                                    ✨ 一鍵排版
                                  </button>
                                  <button onClick={() => setOcrModeDialog("questionText")} className="text-xs text-blue-500 hover:text-blue-700 flex items-center gap-1">
                                    <Camera className="w-3 h-3" />可點此貼圖 OCR
                                  </button>
                                </div>
                              </div>
                              <div onPaste={(e) => handleOcrPaste("questionText", e)}>
                                <RichTextEditor content={inlineEditData.questionText ?? ""} onChange={(v) => setInlineEditData((d: any) => ({ ...d, questionText: v }))} className="text-sm" insertHtmlRef={insertHtmlRefQuestion} />
                              </div>
                              {ocrTarget === "questionText" && imageOcr.isPending && (
                                <div className="flex items-center gap-1.5 mt-1 text-xs text-blue-600">
                                  <Loader2 className="w-3 h-3 animate-spin" />截圖 OCR 辨識中...
                                </div>
                              )}
                            </div>
                            {inlineEditData.questionType === "multiple_choice" && (
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-xs text-muted-foreground font-medium">選項</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const text = (inlineEditData.questionText ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ');
                                    const patterns = [
                                      /[（(][Aa][)）]\s*(.+?)(?=[（(][Bb][)）]|$)/s,
                                      /[（(][Bb][)）]\s*(.+?)(?=[（(][Cc][)）]|$)/s,
                                      /[（(][Cc][)）]\s*(.+?)(?=[（(][Dd][)）]|$)/s,
                                      /[（(][Dd][)）]\s*(.+?)(?=[（(][Ee][)）]|$)/s,
                                    ];
                                    const results = patterns.map(p => { const m = text.match(p); return m ? m[1].trim().replace(/[。，、\s]+$/, '') : ''; });
                                    const updates: any = {};
                                    if (results[0]) updates.optionA = results[0];
                                    if (results[1]) updates.optionB = results[1];
                                    if (results[2]) updates.optionC = results[2];
                                    if (results[3]) updates.optionD = results[3];
                                    const answerMatch = text.match(/答案[：:]*\s*[（(]?([ABCD])[)）]?/i) || text.match(/[（(]([ABCD])[)）]\s*(?:正確|答案|✓|✔)/i);
                                    if (answerMatch) updates.correctAnswer = answerMatch[1].toUpperCase();
                                    if (Object.keys(updates).length > 0) { setInlineEditData((d: any) => ({ ...d, ...updates })); toast.success('選項已自動填入！'); }
                                    else toast.error('未找到選項格式，請確認題目文字包含 (A)(B)(C)(D)');
                                  }}
                                  className="text-xs text-blue-600 hover:text-blue-800 flex items-center gap-1 px-2 py-0.5 rounded border border-blue-200 hover:bg-blue-50 transition-colors"
                                >
                                  🔍 自動解析選項
                                </button>
                              </div>
                            )}
                            {inlineEditData.questionType === "multiple_choice" && (
                              <div className="grid grid-cols-2 gap-2">
                                {["A","B","C","D"].map(opt => (
                                  <div key={opt}>
                                    <p className="text-xs text-muted-foreground mb-0.5">選項 {opt}</p>
                                    <input value={inlineEditData[`option${opt}`] ?? ""} onChange={e => setInlineEditData((d: any) => ({ ...d, [`option${opt}`]: e.target.value }))} className="w-full border rounded px-2 py-1 text-sm bg-background" />
                                  </div>
                                ))}
                                <div>
                                  <div className="flex items-center justify-between mb-0.5">
                                    <p className="text-xs text-muted-foreground">正確答案</p>
                                    <button
                                      onClick={() => { setAiAnsweringId(inlineEditId); aiAnswerQuestion.mutate({ questionId: inlineEditId! }); }}
                                      disabled={aiAnsweringId === inlineEditId}
                                      className="text-xs text-purple-500 hover:text-purple-700 flex items-center gap-1 disabled:opacity-50"
                                      title="AI 自動判斷答案與解析"
                                    >
                                      {aiAnsweringId === inlineEditId ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                                      AI 解答
                                    </button>
                                  </div>
                                  <select value={inlineEditData.correctAnswer ?? ""} onChange={e => setInlineEditData((d: any) => ({ ...d, correctAnswer: e.target.value }))} className="w-full border rounded px-2 py-1 text-sm bg-background">
                                    <option value="">選擇</option>
                                    {["A","B","C","D"].map(v => <option key={v} value={v}>{v}</option>)}
                                  </select>
                                </div>
                              </div>
                            )}
                            {inlineEditData.questionType === "multiple_choice" && (
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <p className="text-xs text-muted-foreground">解析</p>
                                  <div className="flex items-center gap-2">
                                    <button
                                      onClick={() => { setAiExplainingId(inlineEditId); aiExplainQuestion.mutate({ questionId: inlineEditId! }); }}
                                      disabled={aiExplainingId === inlineEditId}
                                      className="text-xs text-purple-500 hover:text-purple-700 flex items-center gap-1 disabled:opacity-50"
                                      title="AI 自動生成解析"
                                    >
                                      {aiExplainingId === inlineEditId ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                                      AI 解析
                                    </button>
                                    <button onClick={() => setOcrModeDialog("explanation")} className="text-xs text-blue-500 hover:text-blue-700 flex items-center gap-1">
                                      <Camera className="w-3 h-3" />貼圖 OCR
                                    </button>
                                  </div>
                                </div>
                                <div onPaste={(e) => handleOcrPaste("explanation", e)}>
                                  <RichTextEditor content={inlineEditData.explanation ?? ""} onChange={(v) => setInlineEditData((d: any) => ({ ...d, explanation: v }))} className="text-sm" insertHtmlRef={insertHtmlRefExplanation} />
                                </div>
                                {ocrTarget === "explanation" && imageOcr.isPending && (
                                  <div className="flex items-center gap-1.5 mt-1 text-xs text-blue-600">
                                    <Loader2 className="w-3 h-3 animate-spin" />截圖 OCR 辨識中...
                                  </div>
                                )}
                              </div>
                            )}
                            {inlineEditData.questionType === "essay" && (
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <p className="text-xs text-muted-foreground">擬答（標準答案）</p>
                                  <div className="flex items-center gap-2">
                                    <button onClick={() => {
                                      const raw = inlineEditData.modelAnswer ?? "";
                                      const formatted = formatLegalHtml(raw);
                                      setInlineEditData((d: any) => ({ ...d, modelAnswer: formatted }));
                                      toast.success("擬答已一鍵排版");
                                    }} className="text-xs text-green-600 hover:text-green-800 flex items-center gap-1">
                                      ✨ 一鍵排版
                                    </button>
                                    <button onClick={() => setOcrModeDialog("modelAnswer")} className="text-xs text-blue-500 hover:text-blue-700 flex items-center gap-1">
                                      <Camera className="w-3 h-3" />可點此貼圖 OCR
                                    </button>
                                  </div>
                                </div>
                                <div onPaste={(e) => handleOcrPaste("modelAnswer", e)}>
                                  <RichTextEditor content={inlineEditData.modelAnswer ?? ""} onChange={(v) => setInlineEditData((d: any) => ({ ...d, modelAnswer: v }))} className="text-sm" insertHtmlRef={insertHtmlRefModelAnswer} />
                                </div>
                                {ocrTarget === "modelAnswer" && imageOcr.isPending && (
                                  <div className="flex items-center gap-1.5 mt-1 text-xs text-blue-600">
                                    <Loader2 className="w-3 h-3 animate-spin" />截圖 OCR 辨識中...
                                  </div>
                                )}
                              </div>
                            )}
                            {inlineEditData.questionType === "essay" && (
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <p className="text-xs text-muted-foreground">實務怎麼說</p>
                                  <div className="flex items-center gap-2">
                                    <button onClick={() => {
                                      const raw = inlineEditData.practicalNote ?? "";
                                      const formatted = formatLegalHtml(raw);
                                      setInlineEditData((d: any) => ({ ...d, practicalNote: formatted }));
                                      toast.success("實務怎麼說已一鍵排版");
                                    }} className="text-xs text-green-600 hover:text-green-800 flex items-center gap-1">
                                      ✨ 一鍵排版
                                    </button>
                                    <button onClick={() => setOcrModeDialog("practicalNote")} className="text-xs text-blue-500 hover:text-blue-700 flex items-center gap-1">
                                      <Camera className="w-3 h-3" />可點此貼圖 OCR
                                    </button>
                                  </div>
                                </div>
                                <div onPaste={(e) => handleOcrPaste("practicalNote", e)}>
                                  <RichTextEditor content={inlineEditData.practicalNote ?? ""} onChange={(v) => setInlineEditData((d: any) => ({ ...d, practicalNote: v }))} className="text-sm" insertHtmlRef={null} />
                                </div>
                                {ocrTarget === "practicalNote" && imageOcr.isPending && (
                                  <div className="flex items-center gap-1.5 mt-1 text-xs text-blue-600">
                                    <Loader2 className="w-3 h-3 animate-spin" />截圖 OCR 辨識中...
                                  </div>
                                )}
                              </div>
                            )}
                            {/* 智能詳解編輯 */}
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <p className="text-xs text-muted-foreground flex items-center gap-1">
                                  <span className="inline-block w-2 h-2 rounded-full bg-purple-400"></span>
                                  智能詳解（學生可見，生成後儲存快取）
                                </p>
                                {inlineEditData.aiExplanation && (
                                  <button onClick={() => setInlineEditData((d: any) => ({ ...d, aiExplanation: null }))} className="text-xs text-red-400 hover:text-red-600">清除</button>
                                )}
                              </div>
                              <textarea
                                value={inlineEditData.aiExplanation ?? ""}
                                onChange={e => setInlineEditData((d: any) => ({ ...d, aiExplanation: e.target.value || null }))}
                                placeholder="尚未生成智能詳解..."
                                rows={4}
                                className="w-full border rounded px-2 py-1.5 text-sm bg-background resize-none font-mono"
                              />
                            </div>
                            {/* PDF 頁碼編輯 */}
                            <div>
                              <p className="text-xs text-muted-foreground mb-0.5">PDF 頁碼</p>
                              <input
                                type="number"
                                min="1"
                                value={inlineEditData.pdfPage ?? ""}
                                onChange={e => setInlineEditData((d: any) => ({ ...d, pdfPage: e.target.value ? parseInt(e.target.value, 10) : null }))}
                                placeholder="未設定"
                                className="w-32 border rounded px-2 py-1 text-sm bg-background"
                              />
                            </div>
                            <div className="flex gap-2 pt-1">
                              <Button size="sm" onClick={() => updateQuestion.mutate({ id: q.id, ...inlineEditData })} disabled={updateQuestion.isPending}>
                                {updateQuestion.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "儲存"}
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => { setInlineEditId(null); setInlineEditData(null); }}>取消</Button>
                            </div>
                          </div>
                        ) : (
                          /* 預覽模式 */
                          <div className="flex items-start gap-2">
                            {/* 勾選框 */}
                            <input
                              type="checkbox"
                              className="mt-1 w-4 h-4 shrink-0 cursor-pointer accent-primary"
                              checked={selectedQuestionIds.has(q.id)}
                              onChange={() => {
                                const next = new Set(selectedQuestionIds);
                                next.has(q.id) ? next.delete(q.id) : next.add(q.id);
                                setSelectedQuestionIds(next);
                              }}
                              onClick={(e) => e.stopPropagation()}
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 mb-1">
                                <span className="text-xs font-medium text-muted-foreground">#{q.questionNumber ?? idx + 1}</span>
                                <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${q.questionType === "multiple_choice" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300" : "bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300"}`}>
                                  {q.questionType === "multiple_choice" ? "選擇題" : "申論題"}
                                </span>
                                {q.pdfPage && (
                                  <button onClick={() => jumpToPdfPage(q.pdfPage!)} className="text-xs text-blue-600 hover:underline">PDF 第 {q.pdfPage} 頁</button>
                                )}
                                {q.sourceTag && (
                                   <span className="text-xs px-1.5 py-0.5 rounded font-medium bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300 max-w-[200px] truncate" title={q.sourceTag}>
                                     {q.sourceTag}
                                   </span>
                                 )}
                                {!!q.isAiAnswered && (
                                  <span className="text-xs px-1.5 py-0.5 rounded bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300">(AI解答)</span>
                                )}
                                {!!q.isAiExplained && (
                                  <span className="text-xs px-1.5 py-0.5 rounded bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300">(AI解析)</span>
                                )}
                               </div>
                              <p className="text-sm line-clamp-2 text-foreground" dangerouslySetInnerHTML={{ __html: q.questionText }} />
                              {q.questionType === "multiple_choice" && q.correctAnswer && (
                                <p className="text-xs text-green-600 mt-0.5">答案：{q.correctAnswer}</p>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {/* 書籤按鈕：直接用題目文字解析來源 */}
                              <button
                                onClick={() => parseQuestionSource.mutate({ questionId: q.id })}
                                disabled={parseQuestionSource.isPending && parseQuestionSource.variables?.questionId === q.id}
                                className="p-1.5 rounded hover:bg-purple-50 text-muted-foreground hover:text-purple-600 transition-colors"
                                title="AI 解析來源（從題目文字辨識）"
                              >
                                {parseQuestionSource.isPending && parseQuestionSource.variables?.questionId === q.id
                                  ? <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-500" />
                                  : <BookMarked className="w-3.5 h-3.5" />}
                              </button>
                              {/* 相機按鈕：點擊後彈出貼圖對話框 */}
                              <button
                                onClick={() => setSourceImgDialogId(q.id)}
                                disabled={parseSourceFromImage.isPending && sourceImgTargetId === q.id}
                                className="p-1.5 rounded hover:bg-blue-50 text-muted-foreground hover:text-blue-600 transition-colors"
                                title="貼上截圖解析來源"
                              >
                                {parseSourceFromImage.isPending && sourceImgTargetId === q.id
                                  ? <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />
                                  : <Camera className="w-3.5 h-3.5" />}
                              </button>
                              <button onClick={() => { setMoveQuestionId(q.id); setMoveToSessionId(""); }} className="p-1.5 rounded hover:bg-orange-50 text-muted-foreground hover:text-orange-600 transition-colors" title="移動到其他場次">
                                <ArrowRightLeft className="w-3.5 h-3.5" />
                              </button>
                              <button onClick={() => { setInlineEditId(q.id); setInlineEditData({ questionType: q.questionType, questionText: q.questionText, optionA: q.optionA, optionB: q.optionB, optionC: q.optionC, optionD: q.optionD, correctAnswer: q.correctAnswer, explanation: q.explanation, modelAnswer: q.modelAnswer, practicalNote: q.practicalNote, pdfPage: q.pdfPage, aiExplanation: q.aiExplanation ?? null }); }} className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors" title="編輯">
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button onClick={() => setDeleteQuestionId(q.id)} className="p-1.5 rounded hover:bg-red-50 text-muted-foreground hover:text-destructive transition-colors" title="刪除">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-6" style={{ display: viewMode === 'questions' ? 'none' : undefined }}>
          {/* ===== 書本列表 ===== */}
          {viewMode === "list" && (
            <div>
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h1 className="text-2xl font-bold">智能題庫管理</h1>
                  <p className="text-sm text-muted-foreground mt-1">上傳解題書 PDF，AI 自動偵測場次並拆解題目</p>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => setShowImportJsonDialog(true)}>
                    <FileJson className="w-4 h-4 mr-2" />
                    匯入 JSON
                  </Button>
                  <Button onClick={() => setShowUploadDialog(true)}>
                    <Upload className="w-4 h-4 mr-2" />
                    上傳解題書
                  </Button>
                </div>
              </div>

              {booksLoading ? (
                <div className="flex items-center justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>
              ) : (books?.length ?? 0) === 0 ? (
                <div className="text-center py-20 text-muted-foreground">
                  <BookMarked className="w-12 h-12 mx-auto mb-3 opacity-30" />
                  <p>尚未上傳任何解題書</p>
                  <Button variant="outline" className="mt-4" onClick={() => setShowUploadDialog(true)}>
                    <Upload className="w-4 h-4 mr-2" />上傳第一本解題書
                  </Button>
                </div>
              ) : (
                <div className="grid gap-4">
                  {(() => {
                    // 依 category 分組
                    const sorted = [...(books ?? [])].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id - b.id);
                    const groups: Record<string, typeof sorted> = {};
                    sorted.forEach(b => {
                      const cat = (b as any).category || '未分類';
                      if (!groups[cat]) groups[cat] = [];
                      groups[cat].push(b);
                    });
                    return Object.entries(groups).map(([cat, groupBooks]) => (
                      <div key={cat}>
                        <div className="flex items-center gap-2 mb-2">
                          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide px-2 py-0.5 bg-muted rounded">{cat}</span>
                        </div>
                        {groupBooks.map(book => (
                    <div key={book.id} className="border rounded-lg p-4 hover:bg-muted/30 transition-colors mb-2">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-semibold text-base">{book.title}</h3>
                            {book.year && <Badge variant="outline">{book.year}年</Badge>}
                            <StatusBadge status={book.processingStatus} />
                            {book.isPublic ? (
                              <Badge variant="secondary" className="text-green-600"><Eye className="w-3 h-3 mr-1" />公開</Badge>
                            ) : (
                              <Badge variant="secondary" className="text-muted-foreground"><EyeOff className="w-3 h-3 mr-1" />未公開</Badge>
                            )}
                            {(book as any).category && <Badge variant="outline" className="text-blue-600 border-blue-300">{(book as any).category}</Badge>}
                          </div>
                          <p className="text-sm text-muted-foreground mt-1">
                            {(book as any).author && <span>作者：{(book as any).author} ｜ </span>}
                            關聯教科書：{book.smartBookTitle} ｜ {book.totalPages} 頁 ｜ {book.sessionCount} 個場次
                          </p>
                          {book.processingStatus !== "ready" && book.processingStatus !== "pending" && (
                            <p className="text-xs text-blue-600 mt-1">{book.processingStep ?? ""}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {/* 排序數字輸入框 */}
                          <div className="flex flex-col items-center gap-0.5">
                            <span className="text-xs text-muted-foreground">排序</span>
                            <input
                              type="number"
                              className="w-14 text-center text-sm border rounded px-1 py-0.5 bg-background"
                              defaultValue={book.sortOrder ?? 0}
                              onBlur={(e) => {
                                if (!book.id) return;
                                const val = parseInt(e.target.value);
                                if (!isNaN(val) && val !== (book.sortOrder ?? 0)) {
                                  updateBook.mutate({ id: book.id as number, sortOrder: val });
                                }
                              }}
                              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                            />
                          </div>
                          {/* 分類標籤輸入框 */}
                          <div className="flex flex-col items-center gap-0.5">
                            <span className="text-xs text-muted-foreground">分類</span>
                            <input
                              type="text"
                              className="w-20 text-center text-sm border rounded px-1 py-0.5 bg-background"
                              placeholder="未分類"
                              defaultValue={(book as any).category ?? ""}
                              onBlur={(e) => {
                                if (!book.id) return;
                                const val = e.target.value.trim();
                                if (val !== ((book as any).category ?? "")) {
                                  updateBook.mutate({ id: book.id as number, category: val || null });
                                }
                              }}
                              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                            />
                          </div>
                          <Button variant="outline" size="sm" onClick={() => { setSelectedBookId(book.id); setViewMode("detail"); }}>
                            <Edit2 className="w-4 h-4 mr-1" />管理
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            title="編輯書本資訊"
                            onClick={() => {
                              setSelectedBookId(book.id);
                              setEditBookTitle(book.title ?? "");
                              setEditBookYear(book.year ? String(book.year) : "");
                              setEditBookAuthor((book as any).author ?? "");
                              setShowEditBookDialog(true);
                            }}
                          >
                            資訊
                          </Button>
                          <Button variant="outline" size="sm" className="text-destructive hover:text-destructive" onClick={() => setDeleteBookId(book.id)}>
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                      </div>
                    ));
                  })()}
                </div>
              )}
            </div>
          )}

          {/* ===== 書本詳情（場次列表） ===== */}
          {viewMode === "detail" && selectedBookId && bookDetail && (
            <div>
              <div className="flex items-start justify-between mb-6">
                <div className="flex gap-4">
                  {/* 封面圖區塊 */}
                  <div className="shrink-0">
                    <div
                      className="w-20 h-28 rounded-lg overflow-hidden border bg-muted cursor-pointer hover:opacity-80 transition-opacity relative group"
                      onClick={() => document.getElementById('cover-upload-input')?.click()}
                      title="點擊上傳封面圖"
                    >
                      {bookDetail.book.coverUrl ? (
                        <img src={bookDetail.book.coverUrl} alt="封面" className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-1">
                          <Upload className="w-5 h-5 text-muted-foreground/50" />
                          <span className="text-xs text-muted-foreground/50">封面</span>
                        </div>
                      )}
                      <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <Upload className="w-5 h-5 text-white" />
                      </div>
                    </div>
                    <input
                      id="cover-upload-input"
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file || !selectedBookId) return;
                        const formData = new FormData();
                        formData.append('file', file);
                        formData.append('solveBookId', String(selectedBookId));
                        try {
                          const res = await fetch('/api/smart-solve/upload-cover', { method: 'POST', body: formData });
                          const json = await res.json();
                          if (json.url) {
                            updateBook.mutate({ id: selectedBookId, coverUrl: json.url });
                            toast.success('封面圖已更新');
                          } else {
                            toast.error('上傳失敗');
                          }
                        } catch {
                          toast.error('上傳失敗');
                        }
                        e.target.value = '';
                      }}
                    />
                  </div>
                  <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-xl font-bold">{bookDetail.book.title}</h2>
                    <button
                      onClick={() => {
                        setEditBookTitle(bookDetail.book.title ?? "");
                        setEditBookYear(bookDetail.book.year ? String(bookDetail.book.year) : "");
                        setEditBookAuthor((bookDetail.book as any).author ?? "");
                        setShowEditBookDialog(true);
                      }}
                      className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                      title="編輯書本資訊"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    {(bookDetail.book as any).author && <span className="text-sm text-muted-foreground">作者：{(bookDetail.book as any).author}</span>}
                    {(bookDetail.book as any).author && bookDetail.book.year && <span className="text-muted-foreground">·</span>}
                    {bookDetail.book.year && <span className="text-sm text-muted-foreground">{bookDetail.book.year}年</span>}
                  </div>
                  <p className="text-sm text-muted-foreground mt-0.5">{bookDetail.book.totalPages} 頁</p>
                  {/* 關聯教科書：已關聯 tag + 搜尋新增 */}
                  <BookRelationEditor
                    solveBookId={selectedBookId!}
                    bookRelations={bookRelations ?? []}
                    smartBooks={smartBooks ?? []}
                    onAdd={(smartBookId) => addBookRelation.mutate({ solveBookId: selectedBookId!, smartBookId })}
                    onRemove={(smartBookId) => removeBookRelation.mutate({ solveBookId: selectedBookId!, smartBookId })}
                  />
                  </div>{/* end title/relation div */}
                </div>{/* end flex gap-4 */}
                <div className="flex items-center gap-2 shrink-0">
                  {/* 公開/隱藏切換 */}
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-muted-foreground">公開</span>
                    <Switch
                      checked={bookDetail.book.isPublic === 1}
                      onCheckedChange={(v) => updateBook.mutate({ id: selectedBookId, isPublic: v })}
                    />
                  </div>
                  {/* 隱藏申論題開關 */}
                  <div className="flex items-center gap-2 border-l pl-2">
                    <span className="text-sm text-muted-foreground whitespace-nowrap">僅選擇題</span>
                    <Switch
                      checked={(bookDetail.book as any).hideEssayQuestions === 1}
                      onCheckedChange={(v) => updateBook.mutate({ id: selectedBookId, hideEssayQuestions: v }, { onSuccess: () => toast.success(v ? '已設為僅顯示選擇題' : '已恢復顯示申論題') })}
                    />
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => getTocPreview.mutate({ solveBookId: selectedBookId! })}
                    disabled={getTocPreview.isPending}
                    title="預覽 PDF 目錄文字（除錯用）"
                  >
                    {getTocPreview.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setShowDetectSettingsDialog(true)}
                    disabled={detectSessions.isPending || ["detecting", "extracting"].includes(bookDetail.book.processingStatus)}
                  >
                    {detectSessions.isPending || bookDetail.book.processingStatus === "detecting" ? (
                      <><Loader2 className="w-4 h-4 mr-2 animate-spin" />偵測中...</>
                    ) : (
                      <><Sparkles className="w-4 h-4 mr-2" />AI 偵測場次</>
                    )}
                  </Button>
                  <Button variant="outline" onClick={() => setShowJsonImportDialog(true)}>
                    <FileJson className="w-4 h-4 mr-2" />匯入 JSON
                  </Button>
                  <Button onClick={() => setShowAddSessionDialog(true)}>
                    <Plus className="w-4 h-4 mr-2" />手動新增場次
                  </Button>
                </div>
              </div>{/* end flex items-start justify-between */}

              {/* 處理狀態 */}
              {["detecting", "extracting"].includes(bookDetail.book.processingStatus) && (
                <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg p-3 mb-4 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  <span className="text-sm text-blue-700 dark:text-blue-400">{bookStatus?.processingStep ?? bookDetail.book.processingStep ?? "處理中..."}</span>
                </div>
              )}
              {bookDetail.book.processingStatus === "failed" && (
                <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-lg p-3 mb-4 flex items-center gap-2">
                  <XCircle className="w-4 h-4 text-red-600" />
                  <span className="text-sm text-red-700 dark:text-red-400">{bookDetail.book.processingStep}</span>
                </div>
              )}

              {/* PDF 預覽（可折疊） */}
              <div className="mb-4">
                <Button variant="outline" size="sm" onClick={() => setShowPdf(v => !v)}>
                  <FileText className="w-4 h-4 mr-2" />{showPdf ? "隱藏 PDF" : "預覽 PDF"}
                </Button>
                {showPdf && (
                  <div className="mt-3 border rounded-lg overflow-hidden" style={{ height: 500 }}>
                    <Suspense fallback={<div className="flex items-center justify-center h-full"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>}>
                      <PdfViewer url={bookDetail.book.pdfUrl} height={500} externalPage={pdfPage} externalPageTs={pdfPageTs} onPageChange={setPdfPage} />
                    </Suspense>
                  </div>
                )}
              </div>

              {/* 場次列表 */}
              {detailLoading ? (
                <div className="flex items-center justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
              ) : bookDetail.sessions.length === 0 ? (
                <div className="text-center py-10 text-muted-foreground">
                  <ClipboardList className="w-10 h-10 mx-auto mb-2 opacity-30" />
                  <p>尚無場次，請使用「AI 偵測場次」或「手動新增場次」</p>
                </div>
              ) : (
                <div className="grid gap-3">
                  {/* 批次拆解工具列 */}
                  <div className="flex items-center justify-between p-3 bg-muted/40 rounded-lg border gap-3">
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        className="w-4 h-4 cursor-pointer"
                        title="全選所有場次"
                        checked={bookDetail.sessions.length > 0 &&
                          bookDetail.sessions.every(s => checkedSessionIds.has(s.id))}
                        onChange={toggleSelectAll}
                      />
                      <span className="text-sm text-muted-foreground">
                        {checkedSessionIds.size > 0
                          ? <span className="text-blue-600 font-medium">已勾選 {checkedSessionIds.size} 個場次</span>
                          : <>共 {bookDetail.sessions.length} 個場次，已拆解 {bookDetail.sessions.filter(s => (s.questionCount ?? 0) > 0).length} 個</>}
                        {batchProgress && (
                          <span className="ml-2 text-blue-600 font-medium">
                            — 正在拆解第 {batchProgress.current}/{batchProgress.total} 個...
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {checkedSessionIds.size > 0 && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-destructive hover:text-destructive border-destructive/40 hover:border-destructive"
                          onClick={() => setShowBatchDeleteConfirm(true)}
                          disabled={batchDeleteSessions.isPending}
                        >
                          <Trash2 className="w-4 h-4 mr-1" />刪除已選 ({checkedSessionIds.size})
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setExtractTypeTarget('batch');
                          setExtractTargetSessionId(null);
                          setShowExtractTypeDialog(true);
                        }}
                        disabled={batchExtracting || extractQuestions.isPending}
                      >
                        {batchExtracting ? (
                          <><Loader2 className="w-4 h-4 mr-2 animate-spin" />拆解中 ({batchProgress?.current}/{batchProgress?.total})...</>
                        ) : checkedSessionIds.size > 0 ? (
                          <><Sparkles className="w-4 h-4 mr-2" />拆解已選 ({checkedSessionIds.size})</>
                        ) : (
                          <><Sparkles className="w-4 h-4 mr-2" />批次拆解未拆解場次</>
                        )}
                      </Button>
                    </div>
                  </div>
                  {bookDetail.sessions.map((session, idx) => {
                    const isDone = (session.questionCount ?? 0) > 0;
                    const isChecked = checkedSessionIds.has(session.id);
                    return (
                    <div key={session.id} className={`border rounded-lg p-4 transition-colors ${
                      isChecked ? 'border-blue-400 bg-blue-50/40 dark:bg-blue-950/20' :
                      isDone ? 'bg-green-50/30 dark:bg-green-950/10 border-green-200 dark:border-green-900' :
                      'hover:bg-muted/30'
                    }`}>
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          {/* 勾選框 */}
                          <input
                            type="checkbox"
                            className="w-4 h-4 mt-1 cursor-pointer shrink-0"
                            checked={isChecked}
                            onChange={() => toggleSession(session.id)}
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm text-muted-foreground">#{idx + 1}</span>
                              <h4 className="font-medium">{session.title}</h4>
                              {session.examCategory && <Badge variant="outline">{session.examCategory}</Badge>}
                              {session.examSubject && <Badge variant="secondary">{session.examSubject}</Badge>}
                              {isDone && (
                                <Badge variant="outline" className="text-green-600 border-green-400">
                                  <CheckCircle className="w-3 h-3 mr-1" />{session.questionCount} 題
                                </Badge>
                              )}
                            </div>
                            <p className="text-sm text-muted-foreground mt-1">
                              PDF 頁：{session.startPage ?? "?"} – {session.endPage ?? "?"}
                              {!isDone && <span className="ml-2 text-orange-500">未拆解</span>}
                              {session.source === "ai_detected" && <span className="ml-2 text-blue-500">（AI 偵測）</span>}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <Button variant="outline" size="sm" onClick={() => {
                            setSelectedSessionId(session.id);
                            setViewMode("questions");
                            // PDF 自動跳到該場次的起始頁
                            if (session.startPage) jumpToPdfPage(session.startPage);
                          }}>
                            <BookOpen className="w-4 h-4 mr-1" />題目管理
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setExtractTypeTarget('single');
                              setExtractTargetSessionId(session.id);
                              setShowExtractTypeDialog(true);
                            }}
                            disabled={extractQuestions.isPending || batchExtracting}
                          >
                            <Sparkles className="w-4 h-4 mr-1" />{isDone ? 'AI 重拆' : 'AI 拆解'}
                          </Button>
                          <Button variant="outline" size="sm" className="text-destructive hover:text-destructive" onClick={() => setDeleteSessionId(session.id)}>
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* questions viewMode 已移至分割畫面（上方） */}
        </div>
      </div>

      {/* ===== AI 偵測場次：拆解特性設定 Dialog ===== */}
      <Dialog open={showDetectSettingsDialog} onOpenChange={(v) => !v && setShowDetectSettingsDialog(false)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>偵測前設定：拆解特性</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-sm text-muted-foreground">設定整本書的拆解特性，AI 偵測場次後會自動套用到所有場次。</p>

            {/* 場次分類方式 */}
            <div>
              <Label className="text-sm font-medium">場次分類方式</Label>
              <div className="flex flex-wrap gap-2 mt-2">
                {([
                  { value: 'auto', label: '自動判斷' },
                  { value: 'chapter', label: '以章節為分類' },
                  { value: 'exam_year', label: '以考試年份為分類' },
                  { value: 'topic', label: '以主題為分類' },
                ] as const).map(opt => (
                  <button key={opt.value} type="button"
                    className={`px-3 py-1 rounded-full text-xs border transition-colors ${
                      detectSessionMode === opt.value
                        ? 'bg-green-500 text-white border-green-500'
                        : 'bg-background border-border hover:bg-muted'
                    }`}
                    onClick={() => setDetectSessionMode(opt.value)}>
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 題型 */}
            <div>
              <Label className="text-sm font-medium">題型</Label>
              <div className="flex flex-wrap gap-2 mt-2">
                {([
                  { value: 'auto', label: '自動判斷' },
                  { value: 'multiple_choice_only', label: '僅選擇題' },
                  { value: 'essay_only', label: '僅申論題' },
                  { value: 'mixed', label: '選擇+申論' },
                ] as const).map(opt => (
                  <button key={opt.value} type="button"
                    className={`px-3 py-1 rounded-full text-xs border transition-colors ${
                      detectQuestionTypeHint === opt.value
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background border-border hover:bg-muted'
                    }`}
                    onClick={() => setDetectQuestionTypeHint(opt.value)}>
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 題目來源 */}
            <div>
              <Label className="text-sm font-medium">題目來源</Label>
              <div className="flex flex-wrap gap-2 mt-2">
                {([
                  { value: 'unknown', label: '不明' },
                  { value: 'university_exam', label: '大學考試（研所等）' },
                  { value: 'national_exam', label: '國考（初等/高考等）' },
                  { value: 'mixed', label: '混合' },
                ] as const).map(opt => (
                  <button key={opt.value} type="button"
                    className={`px-3 py-1 rounded-full text-xs border transition-colors ${
                      detectSourceCategory === opt.value
                        ? 'bg-blue-500 text-white border-blue-500'
                        : 'bg-background border-border hover:bg-muted'
                    }`}
                    onClick={() => setDetectSourceCategory(opt.value)}>
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 有無答案 / 有無解析 */}
            <div className="flex gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={detectHasAnswer} onChange={e => setDetectHasAnswer(e.target.checked)} className="w-4 h-4" />
                <span className="text-sm">有答案</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={detectHasExplanation} onChange={e => setDetectHasExplanation(e.target.checked)} className="w-4 h-4" />
                <span className="text-sm">有解析</span>
              </label>
            </div>

            {/* 額外備註 */}
            <div>
              <Label className="text-sm font-medium">額外備註（給 AI 的提示，可留空）</Label>
              <Input value={detectDecomposeNotes} onChange={e => setDetectDecomposeNotes(e.target.value)}
                placeholder="如：這本書的答案在題目左側，解析在題目下方"
                className="mt-1" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDetectSettingsDialog(false)}>取消</Button>
            <Button onClick={() => {
              setShowDetectSettingsDialog(false);
              detectSessions.mutate({
                solveBookId: selectedBookId!,
                sessionMode: detectSessionMode,
                questionTypeHint: detectQuestionTypeHint,
                hasAnswer: detectHasAnswer,
                hasExplanation: detectHasExplanation,
                sourceCategory: detectSourceCategory,
                decomposeNotes: detectDecomposeNotes || undefined,
              });
            }} disabled={detectSessions.isPending}>
              <Sparkles className="w-4 h-4 mr-2" />開始偵測
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ===== 拆解題型設定 Dialog ===== */}
      <Dialog open={showExtractTypeDialog} onOpenChange={setShowExtractTypeDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>選擇題型</DialogTitle>
          </DialogHeader>
          <div className="py-3">
            <p className="text-sm text-muted-foreground mb-4">
              {extractTypeTarget === 'batch' ? '請選擇批次拆解的題型提示，這將套用到所有場次。' : '請選擇此場次的題型提示。'}
            </p>
            <div className="space-y-2">
              {([
                { value: 'essay_only', label: '全部為申論題', desc: '適用於申論解題書，所有題目強制識別為申論題' },
                { value: 'multiple_choice_only', label: '全部為選擇題', desc: '適用於選擇題解題書' },
                { value: 'mixed', label: '選擇題 + 申論題混合', desc: 'AI 根據選項判斷題型' },
                { value: 'auto', label: 'AI 自動判斷', desc: '完全交由 AI 判斷（可能誤判）' },
              ] as const).map(opt => (
                <label key={opt.value} className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                  extractTypeHint === opt.value ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/40'
                }`}>
                  <input
                    type="radio"
                    name="extractTypeHint"
                    value={opt.value}
                    checked={extractTypeHint === opt.value}
                    onChange={() => setExtractTypeHint(opt.value)}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-medium text-sm">{opt.label}</div>
                    <div className="text-xs text-muted-foreground">{opt.desc}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowExtractTypeDialog(false)}>取消</Button>
            <Button
              onClick={() => {
                setShowExtractTypeDialog(false);
                if (extractTypeTarget === 'single' && extractTargetSessionId !== null) {
                  extractQuestions.mutate({ sessionId: extractTargetSessionId, questionTypeHint: extractTypeHint });
                } else if (extractTypeTarget === 'batch') {
                  handleBatchExtract(extractTypeHint);
                }
              }}
            >
              <Sparkles className="w-4 h-4 mr-2" />開始拆解
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ===== 解題書資訊編輯 Dialog ===== */}
      <Dialog open={showEditBookDialog} onOpenChange={setShowEditBookDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>編輯解題書資訊</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label className="text-sm font-medium">書名標題</Label>
              <Input
                value={editBookTitle}
                onChange={e => setEditBookTitle(e.target.value)}
                placeholder="請輸入書名標題"
                className="mt-1"
              />
            </div>
            <div>
              <Label className="text-sm font-medium">年份（民國年）</Label>
              <Input
                type="number"
                value={editBookYear}
                onChange={e => setEditBookYear(e.target.value)}
                placeholder="如：114"
                className="mt-1"
              />
            </div>
            <div>
              <Label className="text-sm font-medium">作者 / 編著者</Label>
              <Input
                value={editBookAuthor}
                onChange={e => setEditBookAuthor(e.target.value)}
                placeholder="如：王小明著"
                className="mt-1"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEditBookDialog(false)}>取消</Button>
            <Button
              onClick={() => {
                if (!editBookTitle.trim()) return toast.error("請輸入書名標題");
                updateBook.mutate({
                  id: selectedBookId!,
                  title: editBookTitle.trim(),
                  year: editBookYear ? parseInt(editBookYear) : null,
                  author: editBookAuthor.trim() || null,
                }, {
                  onSuccess: () => {
                    setShowEditBookDialog(false);
                    toast.success("書本資訊已更新");
                  }
                });
              }}
              disabled={updateBook.isPending}
            >
              {updateBook.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
              儲存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ===== 上傳解題書 Dialog ===== */}
      <UploadDialog
        open={showUploadDialog}
        onClose={() => setShowUploadDialog(false)}
        smartBooks={smartBooks ?? []}
        onSuccess={() => { setShowUploadDialog(false); refetchBooks(); toast.success("解題書已上傳"); }}
      />
      {/* ===== 匯入 JSON Dialog ===== */}
      <ImportJsonDialog
        open={showImportJsonDialog}
        onClose={() => setShowImportJsonDialog(false)}
        onSuccess={() => { setShowImportJsonDialog(false); refetchBooks(); toast.success("JSON 匯入成功！正在背景解析題目..."); }}
      />

      {/* ===== 新增場次 Dialog ===== */}
      <AddSessionDialog
        open={showAddSessionDialog}
        onClose={() => setShowAddSessionDialog(false)}
        solveBookId={selectedBookId!}
        onSuccess={() => { setShowAddSessionDialog(false); refetchDetail(); toast.success("場次已新增"); }}
      />

      {/* ===== 新增題目 Dialog ===== */}
      <AddQuestionDialog
        open={showAddQuestionDialog}
        onClose={() => setShowAddQuestionDialog(false)}
        sessionId={selectedSessionId!}
        onSuccess={() => { setShowAddQuestionDialog(false); refetchQuestions(); toast.success("題目已新增"); }}
      />

      <SmartSolveJsonImportDialog
        open={showJsonImportDialog}
        onClose={() => setShowJsonImportDialog(false)}
        solveBookId={selectedBookId!}
        sessions={bookDetail?.sessions ?? []}
        onSuccess={(sessionId) => {
          setShowJsonImportDialog(false);
          setSelectedSessionId(sessionId);
          refetchDetail();
          refetchQuestions();
          toast.success("JSON 題目已匯入 Smart Solve");
        }}
      />

      {/* ===== 編輯題目 Dialog ===== */}
      {editQuestion && (
        <EditQuestionDialog
          open={!!editQuestion}
          question={editQuestion}
          onClose={() => setEditQuestion(null)}
          onSave={(data) => updateQuestion.mutate({ id: editQuestion.id, ...data })}
          isPending={updateQuestion.isPending}
        />
      )}

      {/* ===== 刪除確認 ===== */}
      <AlertDialog open={!!deleteBookId} onOpenChange={(v) => !v && setDeleteBookId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>確認刪除解題書？</AlertDialogTitle>
            <AlertDialogDescription>此操作將刪除解題書及所有場次、題目，無法復原。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={() => { deleteBook.mutate({ id: deleteBookId! }); setDeleteBookId(null); }} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              確認刪除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deleteSessionId} onOpenChange={(v) => !v && setDeleteSessionId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>確認刪除場次？</AlertDialogTitle>
            <AlertDialogDescription>此操作將刪除場次及所有題目，無法復原。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={() => { deleteSession.mutate({ id: deleteSessionId! }); setDeleteSessionId(null); }} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              確認刪除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ===== 批次刪除場次確認 ===== */}
      <AlertDialog open={showBatchDeleteConfirm} onOpenChange={(v) => !v && setShowBatchDeleteConfirm(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>確認批次刪除 {checkedSessionIds.size} 個場次？</AlertDialogTitle>
            <AlertDialogDescription>此操作將刪除選取的 {checkedSessionIds.size} 個場次及其所有題目，無法復原。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                batchDeleteSessions.mutate({ ids: Array.from(checkedSessionIds) });
                setShowBatchDeleteConfirm(false);
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              確認刪除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deleteQuestionId} onOpenChange={(v) => !v && setDeleteQuestionId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>確認刪除題目？</AlertDialogTitle>
            <AlertDialogDescription>此操作無法復原。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={() => { deleteQuestion.mutate({ id: deleteQuestionId! }); setDeleteQuestionId(null); }} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              確認刪除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ===== 批次刪除題目確認 Dialog ===== */}
      <AlertDialog open={batchDeleteQConfirmOpen} onOpenChange={(v) => !v && setBatchDeleteQConfirmOpen(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>確認批次刪除？</AlertDialogTitle>
            <AlertDialogDescription>將刪除已勾選的 {selectedQuestionIds.size} 題題目，此操作無法復原。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setBatchDeleteQConfirmOpen(false)}>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => batchDeleteQuestions.mutate({ ids: Array.from(selectedQuestionIds) })}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={batchDeleteQuestions.isPending}
            >
              {batchDeleteQuestions.isPending ? "刪除中..." : "確認刪除"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ===== 搜尋取代 Dialog ===== */}
      <Dialog open={showReplaceDialog} onOpenChange={(v) => { if (!v) setShowReplaceDialog(false); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span>🔍</span>搜尋取代（對所有題目）
            </DialogTitle>
            <DialogDescription>對目前場次所有題目進行全文字串取代，操作不可復原。</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <label className="text-sm font-medium mb-1 block">搜尋文字</label>
              <input
                value={replaceSearch}
                onChange={(e) => setReplaceSearch(e.target.value)}
                placeholder="輸入要搜尋的內容（支援特殊符號）"
                className="w-full border rounded px-3 py-2 text-sm bg-background"
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">取代為</label>
              <input
                value={replaceWith}
                onChange={(e) => setReplaceWith(e.target.value)}
                placeholder="輸入取代內容（留空則刪除該字串）"
                className="w-full border rounded px-3 py-2 text-sm bg-background"
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">套用欄位</label>
              <div className="flex flex-wrap gap-2">
                {[
                  { key: 'questionText', label: '題目文字' },
                  { key: 'modelAnswer', label: '擬答' },
                  { key: 'practicalNote', label: '實務怎麼說' },
                  { key: 'explanation', label: '解析' },
                ].map(({ key, label }) => (
                  <label key={key} className="flex items-center gap-1.5 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={replaceFields.includes(key)}
                      onChange={(e) => {
                        if (e.target.checked) setReplaceFields(f => [...f, key]);
                        else setReplaceFields(f => f.filter(x => x !== key));
                      }}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowReplaceDialog(false)}>取消</Button>
            <Button
              onClick={() => {
                if (!replaceSearch.trim() || !selectedSessionId) return;
                batchReplaceText.mutate({
                  sessionId: selectedSessionId,
                  search: replaceSearch,
                  replace: replaceWith,
                  fields: replaceFields as any,
                });
              }}
              disabled={!replaceSearch.trim() || replaceFields.length === 0 || batchReplaceText.isPending}
            >
              {batchReplaceText.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
              確認取代
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ===== 全自動批次辨識 Dialog ===== */}
      <Dialog open={showAutoBatchDialog} onOpenChange={(v) => { if (!v && !autoBatchRunning) setShowAutoBatchDialog(false); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span>🤖</span>全自動批次辨識
            </DialogTitle>
            <DialogDescription>
              自動每 {autoBatchBatchSize} 頁一批，依序執行兩階段辨識並存入資料庫。預計每批 60-120 秒。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {!autoBatchRunning && !autoBatchResults && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-sm font-medium mb-1 block">起始頁碼</label>
                    <input
                      type="number" min={1}
                      value={autoBatchStartPage}
                      onChange={(e) => setAutoBatchStartPage(Number(e.target.value))}
                      className="w-full border rounded px-3 py-2 text-sm bg-background"
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-1 block">結束頁碼</label>
                    <input
                      type="number" min={1}
                      value={autoBatchEndPage}
                      onChange={(e) => setAutoBatchEndPage(Number(e.target.value))}
                      className="w-full border rounded px-3 py-2 text-sm bg-background"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-sm font-medium mb-1 block">每批頁數（建議 10-15 頁）</label>
                  <input
                    type="number" min={5} max={20}
                    value={autoBatchBatchSize}
                    onChange={(e) => setAutoBatchBatchSize(Math.min(20, Math.max(5, Number(e.target.value))))}
                    className="w-full border rounded px-3 py-2 text-sm bg-background"
                  />
                </div>
                <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-lg p-3 text-sm text-amber-800 dark:text-amber-200">
                  <p className="font-medium mb-1">注意事項</p>
                  <ul className="space-y-1 text-xs list-disc list-inside">
                    <li>辨識結果直接存入資料庫，不需人工確認</li>
                    <li>共 {Math.ceil((autoBatchEndPage - autoBatchStartPage + 1) / autoBatchBatchSize)} 批，預計 {Math.ceil((autoBatchEndPage - autoBatchStartPage + 1) / autoBatchBatchSize) * 2} 分鐘</li>
                    <li>辨識中請勿關閉此視窗</li>
                  </ul>
                </div>
              </>
            )}
            {autoBatchRunning && (
              <div className="flex flex-col items-center gap-4 py-6">
                <Loader2 className="w-10 h-10 animate-spin text-purple-500" />
                <div className="text-center">
                  <p className="font-medium">辨識中，請勿關閉...</p>
                  <p className="text-sm text-muted-foreground mt-1">第一階段 OCR 辨識文字，第二階段提取結構化題目</p>
                </div>
              </div>
            )}
            {autoBatchResults && (
              <div className="space-y-2">
                <p className="font-medium text-green-600">辨識完成！</p>
                <div className="max-h-48 overflow-y-auto space-y-1">
                  {autoBatchResults.map((r) => (
                    <div key={r.batchIndex} className={`flex items-center justify-between text-sm px-3 py-1.5 rounded ${
                      r.error ? 'bg-red-50 dark:bg-red-950/20 text-red-700 dark:text-red-300' : 'bg-green-50 dark:bg-green-950/20 text-green-700 dark:text-green-300'
                    }`}>
                      <span>第 {r.startPage}-{r.endPage} 頁</span>
                      <span>{r.error ? `失敗: ${r.error}` : `存入 ${r.savedCount} 題`}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAutoBatchDialog(false)} disabled={autoBatchRunning}>關閉</Button>
            {!autoBatchResults && (
              <Button
                className="bg-purple-600 hover:bg-purple-700 text-white"
                onClick={() => {
                  if (!selectedSessionId || !selectedBookId) return;
                  setAutoBatchRunning(true);
                  autoBatchVisionRecognize.mutate({
                    solveBookId: selectedBookId,
                    sessionId: selectedSessionId,
                    startPage: autoBatchStartPage,
                    endPage: autoBatchEndPage,
                    batchSize: autoBatchBatchSize,
                  });
                }}
                disabled={autoBatchRunning || autoBatchEndPage < autoBatchStartPage}
              >
                {autoBatchRunning ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />辨識中...</> : <>🤖 開始全自動辨識</>}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ===== 移動題目到其他場次 Dialog ===== */}
      <Dialog open={!!moveQuestionId} onOpenChange={(v) => { if (!v) { setMoveQuestionId(null); setMoveToSessionId(""); } }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-orange-600" />
              移動題目到其他場次
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground">選擇要移動到的場次：</p>
            <select
              value={moveToSessionId}
              onChange={(e) => setMoveToSessionId(e.target.value)}
              className="w-full border rounded px-3 py-2 text-sm bg-background"
            >
              <option value="">請選擇場次</option>
              {bookDetail?.sessions?.filter(s => s.id !== selectedSessionId).map(s => (
                <option key={s.id} value={String(s.id)}>{s.title}</option>
              ))}
            </select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setMoveQuestionId(null); setMoveToSessionId(""); }}>取消</Button>
            <Button
              disabled={!moveToSessionId || moveQuestion.isPending}
              onClick={() => {
                if (!moveQuestionId || !moveToSessionId) return;
                moveQuestion.mutate({ id: moveQuestionId, sessionId: parseInt(moveToSessionId, 10) });
              }}
            >
              {moveQuestion.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "確認移動"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ===== 截圖貼上解析來源 Dialog ===== */}
      <Dialog open={!!sourceImgDialogId} onOpenChange={(v) => { if (!v) setSourceImgDialogId(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Camera className="w-4 h-4 text-blue-600" />
              貼上截圖解析來源
            </DialogTitle>
          </DialogHeader>
          <div
            className="border-2 border-dashed border-blue-300 rounded-lg p-6 text-center cursor-pointer focus:outline-none focus:border-blue-500 bg-blue-50/50"
            tabIndex={0}
            autoFocus
            onPaste={(e) => {
              const items = e.clipboardData?.items;
              if (!items) return;
              for (const item of Array.from(items)) {
                if (item.type.startsWith("image/")) {
                  e.preventDefault();
                  const file = item.getAsFile();
                  if (!file || !sourceImgDialogId) return;
                  const reader = new FileReader();
                  reader.onload = (ev) => {
                    const base64 = ev.target?.result as string;
                    setSourceImgTargetId(sourceImgDialogId);
                    setSourceImgDialogId(null);
                    parseSourceFromImage.mutate({ questionId: sourceImgDialogId, imageBase64: base64 });
                  };
                  reader.readAsDataURL(file);
                  return;
                }
              }
              toast.info("剪貼板中沒有圖片，請先截圖再貼上");
            }}
          >
            <Camera className="w-8 h-8 text-blue-400 mx-auto mb-2" />
            <p className="text-sm font-medium text-blue-700">這裡已自動等待貼上</p>
            <p className="text-xs text-muted-foreground mt-1">截圖後按 <kbd className="px-1.5 py-0.5 rounded bg-gray-200 text-gray-700 font-mono text-xs">Ctrl+V</kbd> 貼上即可</p>
          </div>
          <p className="text-xs text-muted-foreground text-center">對話框開啟後直接貼上，不需點擊其他地方</p>
        </DialogContent>
      </Dialog>

      {/* ===== 貼上截圖選擇 Dialog：插入圖片 or 辨識文字 ===== */}
      <Dialog open={!!pasteChoiceDialog} onOpenChange={(v) => { if (!v) setPasteChoiceDialog(null); }}>
        <DialogContent className="max-w-xs">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Camera className="w-4 h-4 text-blue-600" />
              選擇貼上方式
            </DialogTitle>
          </DialogHeader>
          {pasteChoiceDialog && (
            <div className="space-y-3">
              {/* 截圖預覽 */}
              <div className="rounded-lg overflow-hidden border border-gray-200 max-h-32">
                <img src={pasteChoiceDialog.base64} alt="截圖預覽" className="w-full object-contain" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => {
                    const { field, base64 } = pasteChoiceDialog!;
                    setPasteChoiceDialog(null);
                    // 插入圖片：將 base64 圖片插入編輯器
                    const imgHtml = `<img src="${base64}" style="max-width:100%;" />`;
                    const current = field === "questionText" ? inlineEditData?.questionText : field === "explanation" ? inlineEditData?.explanation : inlineEditData?.modelAnswer;
                    setInlineEditData((d: any) => ({ ...d, [field]: (current ?? '') + imgHtml }));
                    toast.success("圖片已插入");
                  }}
                  className="flex flex-col items-center gap-2 p-4 rounded-lg border-2 border-green-200 hover:border-green-400 hover:bg-green-50 transition-colors"
                >
                  <span className="text-2xl">🖼️</span>
                  <span className="text-sm font-medium">插入圖片</span>
                  <span className="text-xs text-muted-foreground text-center">圖片直接嵌入內容</span>
                </button>
                <button
                  onClick={() => {
                    const { field, base64 } = pasteChoiceDialog!;
                    setPasteChoiceDialog(null);
                    setOcrPreviewImg(base64);
                    setOcrTarget(field);
                    imageOcr.mutate({ imageBase64: base64, hint: field === "questionText" ? "題目文字" : field === "explanation" ? "解析文字" : "標準答案" });
                  }}
                  className="flex flex-col items-center gap-2 p-4 rounded-lg border-2 border-blue-200 hover:border-blue-400 hover:bg-blue-50 transition-colors"
                >
                  <span className="text-2xl">🔤</span>
                  <span className="text-sm font-medium">辨識文字</span>
                  <span className="text-xs text-muted-foreground text-center">AI OCR 轉成文字內容</span>
                </button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ===== OCR 方式選擇 Dialog ===== */}
      <Dialog open={!!ocrModeDialog} onOpenChange={(v) => { if (!v) setOcrModeDialog(null); }}>
        <DialogContent className="max-w-xs">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Camera className="w-4 h-4 text-blue-600" />
              選擇輸入方式
            </DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-2">
            <button
              onClick={() => { setOcrImgPasteDialog(ocrModeDialog); setOcrModeDialog(null); }}
              className="flex flex-col items-center gap-2 p-4 rounded-lg border-2 border-blue-200 hover:border-blue-400 hover:bg-blue-50 transition-colors"
            >
              <Camera className="w-8 h-8 text-blue-500" />
              <span className="text-sm font-medium">截圖貼圖</span>
              <span className="text-xs text-muted-foreground text-center">Ctrl+V 貼上截圖圖片，AI 辨識文字</span>
            </button>
            <button
              onClick={() => {
                const field = ocrModeDialog;
                setOcrModeDialog(null);
                if (!field || !inlineEditData) return;
                const text = field === "questionText" ? inlineEditData.questionText : field === "explanation" ? inlineEditData.explanation : inlineEditData.modelAnswer;
                const plainText = text?.replace(/<[^>]+>/g, '') ?? '';
                if (!plainText.trim()) { toast.info("欄位文字為空，無法辨識"); return; }
                setOcrTarget(field);
                imageOcr.mutate({ imageBase64: '', hint: field === "questionText" ? "題目文字" : field === "explanation" ? "解析文字" : "標準答案", textContent: plainText });
              }}
              className="flex flex-col items-center gap-2 p-4 rounded-lg border-2 border-purple-200 hover:border-purple-400 hover:bg-purple-50 transition-colors"
            >
              <BookMarked className="w-8 h-8 text-purple-500" />
              <span className="text-sm font-medium">文字辨識</span>
              <span className="text-xs text-muted-foreground text-center">從現有文字內容 AI 整理格式</span>
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ===== OCR 截圖貼上 Dialog ===== */}
      <Dialog open={!!ocrImgPasteDialog} onOpenChange={(v) => { if (!v) setOcrImgPasteDialog(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Camera className="w-4 h-4 text-blue-600" />
              貼上截圖辨識文字
            </DialogTitle>
          </DialogHeader>
          <div
            className="border-2 border-dashed border-blue-300 rounded-lg p-6 text-center focus:outline-none focus:border-blue-500 bg-blue-50/50"
            tabIndex={0}
            autoFocus
            onPaste={(e) => {
              const items = e.clipboardData?.items;
              if (!items) return;
              for (const item of Array.from(items)) {
                if (item.type.startsWith("image/")) {
                  e.preventDefault();
                  const file = item.getAsFile();
                  if (!file || !ocrImgPasteDialog) return;
                  const reader = new FileReader();
                  reader.onload = (ev) => {
                    const base64 = ev.target?.result as string;
                    const field = ocrImgPasteDialog;
                    setOcrImgPasteDialog(null);
                    setOcrTarget(field);
                    setOcrPreviewImg(base64);
                    imageOcr.mutate({ imageBase64: base64, hint: field === "questionText" ? "題目文字" : field === "explanation" ? "解析文字" : "標準答案" });
                  };
                  reader.readAsDataURL(file);
                  return;
                }
              }
              toast.info("剪貼板中沒有圖片，請先截圖再貼上");
            }}
          >
            <Camera className="w-8 h-8 text-blue-400 mx-auto mb-2" />
            <p className="text-sm font-medium text-blue-700">這裡已自動等待貼上</p>
            <p className="text-xs text-muted-foreground mt-1">截圖後按 <kbd className="px-1.5 py-0.5 rounded bg-gray-200 text-gray-700 font-mono text-xs">Ctrl+V</kbd> 貼上即可</p>
          </div>
          <p className="text-xs text-muted-foreground text-center">對話框開啟後直接貼上，不需點擊其他地方</p>
        </DialogContent>
      </Dialog>

      {/* ===== AI 視覺辨識 Dialog ===== */}
      <Dialog open={showVisionDialog} onOpenChange={(v) => {
        if (!v) { setShowVisionDialog(false); setVisionResults(null); }
      }}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Eye className="w-5 h-5 text-purple-600" />
              AI 視覺辨識題目
            </DialogTitle>
          </DialogHeader>

          {/* 步驟 1：設定頁碼範圍 */}
          {!visionResults && (
            <div className="space-y-5 py-2">
              <p className="text-sm text-muted-foreground">
                指定 PDF 頁碼範圍，系統將那幾頁轉成圖片後用 AI Vision 辨識題目。最多一次辨識 10 頁。
              </p>
              <p className="text-xs text-amber-600 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 rounded px-3 py-2">
                ⚠️ 解題書提示：一道申論題的「爭點解析」「解題架構」「擬答」「實務怎麼說」通常跨多頁，建議將結束頁碼設為起始頁 +9，確保全部內容都在辨識範圍內。
              </p>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>起始頁碼</Label>
                  <Input
                    type="number" min={1}
                    value={visionStartPage}
                    onChange={e => setVisionStartPage(Math.max(1, parseInt(e.target.value) || 1))}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label>結束頁碼（最多起始頁 +9）</Label>
                  <Input
                    type="number" min={1}
                    value={visionEndPage}
                    onChange={e => setVisionEndPage(Math.max(visionStartPage, parseInt(e.target.value) || visionStartPage))}
                    className="mt-1"
                  />
                  {visionEndPage > visionStartPage + 9 && (
                    <p className="text-xs text-amber-600 mt-1">超過 10 頁將自動截斷為 {visionStartPage + 9} 頁</p>
                  )}
                </div>
              </div>
              <div>
                <Label>題型提示</Label>
                <div className="flex gap-2 mt-1">
                  {(["auto", "multiple_choice", "essay"] as const).map(t => (
                    <button
                      key={t}
                      onClick={() => setVisionQuestionType(t)}
                      className={`px-3 py-1.5 rounded text-sm font-medium border transition-colors ${
                        visionQuestionType === t
                          ? "bg-purple-600 text-white border-purple-600"
                          : "border-border hover:border-purple-400 text-muted-foreground"
                      }`}
                    >
                      {t === "auto" ? "自動判斷" : t === "multiple_choice" ? "選擇題" : "申論題"}
                    </button>
                  ))}
                </div>
              </div>
              <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded p-3 text-xs text-amber-700 dark:text-amber-400 space-y-1">
                {visionRecognize.isPending ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span className="font-medium">辨識中，請耐心等候...</span>
                    </div>
                    <div className="text-xs space-y-0.5 pl-5">
                      <div>• 第一階段：PDF 圖片 → Markdown OCR 辨識（忠實轉寫所有文字）</div>
                      <div>• 第二階段：Markdown → 結構化 JSON（提取題目/擬答/實務怎麼說）</div>
                      <div>• 預計時間：60-120 秒（20 頁內）</div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div>⚠️ 兩階段辨識：先 OCR 轉成文字，再提取結構，辨識更完整。</div>
                    <div>頁數上限已提升為 20 頁，適合跨頁的長答題。</div>
                    <div>預計時間：60-120 秒，請耐心等候。</div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* 步驟 2：辨識結果審閱 */}
          {visionResults && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">辨識到 <span className="text-purple-600">{visionResults.length}</span> 題題目，請勾選要存入的題目：</p>
                <div className="flex gap-2">
                  <button onClick={() => setVisionChecked(new Set(visionResults.map((_: any, i: number) => i)))} className="text-xs text-blue-600 hover:underline">全選</button>
                  <button onClick={() => setVisionChecked(new Set())} className="text-xs text-muted-foreground hover:underline">全不選</button>
                </div>
              </div>
              <div className="divide-y border rounded max-h-[50vh] overflow-y-auto">
                {visionResults.map((q: any, i: number) => (
                  <div key={i} className={`p-3 flex items-start gap-3 ${visionChecked.has(i) ? "" : "opacity-50"}`}>
                    <input
                      type="checkbox"
                      checked={visionChecked.has(i)}
                      onChange={() => setVisionChecked(prev => {
                        const next = new Set(prev);
                        if (next.has(i)) next.delete(i); else next.add(i);
                        return next;
                      })}
                      className="mt-1 accent-purple-600"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-medium text-muted-foreground">#{q.questionNumber ?? i + 1}</span>
                        <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${
                          q.questionType === "multiple_choice"
                            ? "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
                            : "bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300"
                        }`}>
                          {q.questionType === "multiple_choice" ? "選擇題" : "申論題"}
                        </span>
                        {q.pdfPage && (
                          <button
                            onClick={() => { setShowVisionDialog(false); jumpToPdfPage(q.pdfPage!); }}
                            className="text-xs text-blue-600 hover:underline"
                            title="點擊跳至 PDF 頁"
                          >
                            PDF p.{q.pdfPage}
                          </button>
                        )}
                      </div>
                      <p className="text-sm text-foreground line-clamp-2">{q.questionText}</p>
                      {q.questionType === "multiple_choice" && q.correctAnswer && (
                        <p className="text-xs text-green-600 mt-0.5">答案：{q.correctAnswer}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">已勾選 {visionChecked.size} / {visionResults.length} 題</p>
            </div>
          )}

          <DialogFooter className="gap-2">
            {!visionResults ? (
              <>
                <Button variant="outline" onClick={() => setShowVisionDialog(false)}>取消</Button>
                <Button
                  className="bg-purple-600 hover:bg-purple-700 text-white"
                  onClick={() => visionRecognize.mutate({
                    solveBookId: selectedBookId!,
                    sessionId: selectedSessionId ?? undefined,
                    startPage: visionStartPage,
                    endPage: visionEndPage,
                    questionType: visionQuestionType,
                  })}
                  disabled={visionRecognize.isPending}
                >
                  {visionRecognize.isPending
                    ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />辨識中...請耐心等候</>
                    : <><Eye className="w-4 h-4 mr-2" />開始 AI 視覺辨識</>}
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => setVisionResults(null)}>返回重新設定</Button>
                <Button variant="outline" onClick={() => { setShowVisionDialog(false); setVisionResults(null); }}>關閉</Button>
                <Button
                  className="bg-purple-600 hover:bg-purple-700 text-white"
                  onClick={handleSaveVisionResults}
                  disabled={visionSaving || visionChecked.size === 0}
                >
                  {visionSaving
                    ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />存入中...</>
                    : `存入已勾選 ${visionChecked.size} 題`}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 目錄文字預覽 Dialog */}
      <Dialog open={showTocDialog} onOpenChange={(v) => !v && setShowTocDialog(false)}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>🔍 PDF 目錄文字預覽（除錯用）</DialogTitle>
          </DialogHeader>
          {tocPreviewData && (
            <div className="space-y-4">
              <div className="flex gap-4 text-sm">
                <span className="font-medium">總頁數：{tocPreviewData.totalPages}</span>
                <span className={`font-medium ${tocPreviewData.regexMatchCount >= 2 ? 'text-green-600' : 'text-red-600'}`}>
                  Regex 匹配：{tocPreviewData.regexMatchCount} 個場次
                  {tocPreviewData.regexMatchCount >= 2 ? ' ✅' : ' ❌（將用 AI fallback）'}
                </span>
              </div>
              {tocPreviewData.regexMatchCount >= 2 && (
                <div>
                  <p className="text-sm font-medium mb-2">🎯 Regex 匹配結果：</p>
                  <div className="bg-green-50 dark:bg-green-950/30 rounded p-3 text-xs space-y-1 max-h-40 overflow-y-auto">
                    {tocPreviewData.regexMatches.map((m, i) => (
                      <div key={i}><span className="text-green-700 dark:text-green-400">{m.title}</span> → p.{m.startPage}</div>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <p className="text-sm font-medium mb-2">📄 PDF 前 8 頁原始文字：</p>
                <pre className="bg-muted rounded p-3 text-xs whitespace-pre-wrap max-h-60 overflow-y-auto font-mono">{tocPreviewData.tocText}</pre>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowTocDialog(false)}>關閉</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 截圖辨識 Dialog */}
      <Dialog open={showCropVisionDialog} onOpenChange={(v) => { if (!v) { setShowCropVisionDialog(false); setCropVisionResults(null); } }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>✂️ 截圖辨識題目</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {/* 截圖預覽 */}
            {cropImageDataUrl && (
              <div className="border rounded-lg overflow-hidden">
                <p className="text-xs text-muted-foreground px-3 py-1.5 bg-muted/30 border-b">PDF 截圖區域（第 {pdfPage} 頁）</p>
                <img src={cropImageDataUrl} alt="截圖區域" className="w-full object-contain max-h-64" />
              </div>
            )}
            {!cropVisionResults ? (
              <div className="text-sm text-muted-foreground">
                <p>將截圖區域送給 AI Vision 辨識題目。</p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium">辨識到 <span className="text-orange-600">{cropVisionResults.length}</span> 題題目，請勾選要存入的題目：</p>
                  <div className="flex gap-2">
                    <button onClick={() => setCropVisionChecked(new Set(cropVisionResults!.map((_: any, i: number) => i)))} className="text-xs text-blue-600 hover:underline">全選</button>
                    <button onClick={() => setCropVisionChecked(new Set())} className="text-xs text-muted-foreground hover:underline">全不選</button>
                  </div>
                </div>
                <div className="divide-y border rounded max-h-[40vh] overflow-y-auto">
                  {cropVisionResults.map((q: any, i: number) => (
                    <div key={i} className={`p-3 flex items-start gap-3 ${cropVisionChecked.has(i) ? "" : "opacity-50"}`}>
                      <input
                        type="checkbox"
                        checked={cropVisionChecked.has(i)}
                        onChange={() => setCropVisionChecked(prev => {
                          const next = new Set(prev);
                          if (next.has(i)) next.delete(i); else next.add(i);
                          return next;
                        })}
                        className="mt-1 accent-orange-500"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-xs font-medium text-muted-foreground">#{q.questionNumber ?? i + 1}</span>
                          <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${
                            q.questionType === "multiple_choice"
                              ? "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
                              : "bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300"
                          }`}>
                            {q.questionType === "multiple_choice" ? "選擇題" : "申論題"}
                          </span>
                        </div>
                        <p className="text-sm text-foreground line-clamp-3">{q.questionText}</p>
                        {q.questionType === "multiple_choice" && q.correctAnswer && (
                          <p className="text-xs text-green-600 mt-0.5">答案：{q.correctAnswer}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">已勾選 {cropVisionChecked.size} / {cropVisionResults.length} 題</p>
              </div>
            )}
          </div>
          <DialogFooter className="gap-2">
            {!cropVisionResults ? (
              <>
                <Button variant="outline" onClick={() => { setShowCropVisionDialog(false); setCropImageDataUrl(null); }}>取消</Button>
                <Button
                  className="bg-orange-500 hover:bg-orange-600 text-white"
                  onClick={handleCropAndRecognize}
                  disabled={cropVisionRecognize.isPending || !cropImageDataUrl}
                >
                  {cropVisionRecognize.isPending
                    ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />辨識中...</>
                    : <><Camera className="w-4 h-4 mr-2" />AI 辨識截圖內容</>}
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => setCropVisionResults(null)}>返回重新辨識</Button>
                <Button variant="outline" onClick={() => { setShowCropVisionDialog(false); setCropVisionResults(null); }}>關閉</Button>
                <Button
                  className="bg-orange-500 hover:bg-orange-600 text-white"
                  onClick={handleSaveCropVisionResults}
                  disabled={cropVisionSaving || cropVisionChecked.size === 0}
                >
                  {cropVisionSaving
                    ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />存入中...</>
                    : `存入已勾選 ${cropVisionChecked.size} 題`}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ===== 上傳解題書 Dialog =====
function UploadDialog({ open, onClose, smartBooks, onSuccess }: {
  open: boolean;
  onClose: () => void;
  smartBooks: Array<{ id: number; title: string; author: string | null }>;
  onSuccess: () => void;
}) {
  const [title, setTitle] = useState("");
  const [year, setYear] = useState("");
  const [bookId, setBookId] = useState("");
  const [bookType, setBookType] = useState<'by_session' | 'by_topic'>('by_session');
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const upload = trpc.smartSolveAdmin.upload.useMutation({
    onSuccess: () => { onSuccess(); setTitle(""); setYear(""); setBookId(""); setBookType('by_session'); setPdfFile(null); },
    onError: (e) => { toast.error(e.message); setIsUploading(false); },
  });

  const handleSubmit = async () => {
    if (!title.trim()) return toast.error("請輸入解題書名稱");
    if (!bookId) return toast.error("請選擇關聯教科書");
    if (!pdfFile) return toast.error("請選擇 PDF 檔案");
    setIsUploading(true);
    try {
      const buf = await pdfFile.arrayBuffer();
      const pdfBase64 = btoa(new Uint8Array(buf).reduce((d, b) => d + String.fromCharCode(b), ""));
      upload.mutate({
        title: title.trim(),
        year: year ? parseInt(year) : undefined,
        bookId: parseInt(bookId),
        pdfBase64,
        fileName: pdfFile.name,
        bookType,
      });
    } catch (e: any) {
      toast.error("轉換失敗：" + e.message);
      setIsUploading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>上傳解題書</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div>
            <Label>解題書名稱 *</Label>
            <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="如：114年公務員考試解題全攻略" className="mt-1" />
          </div>
          <div>
            <Label>年份</Label>
            <Input value={year} onChange={e => setYear(e.target.value)} placeholder="如：114" type="number" className="mt-1" />
          </div>
          <div>
            <Label>關聯教科書 *</Label>
            <Select value={bookId} onValueChange={setBookId}>
              <SelectTrigger className="mt-1">
                <SelectValue placeholder="選擇關聯的教科書" />
              </SelectTrigger>
              <SelectContent>
                {smartBooks.map(b => (
                  <SelectItem key={b.id} value={String(b.id)}>{b.title}{b.author ? ` (${b.author})` : ""}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>書本類型 *</Label>
            <div className="mt-1 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setBookType('by_session')}
                className={`p-3 rounded-lg border-2 text-left transition-colors ${
                  bookType === 'by_session'
                    ? 'border-blue-500 bg-blue-50 text-blue-700'
                    : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <div className="font-medium text-sm">按場次</div>
                <div className="text-xs text-gray-500 mt-0.5">年份/考試場次分類</div>
              </button>
              <button
                type="button"
                onClick={() => setBookType('by_topic')}
                className={`p-3 rounded-lg border-2 text-left transition-colors ${
                  bookType === 'by_topic'
                    ? 'border-orange-500 bg-orange-50 text-orange-700'
                    : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <div className="font-medium text-sm">按主題</div>
                <div className="text-xs text-gray-500 mt-0.5">主題/章節分類</div>
              </button>
            </div>
          </div>
          <div>
            <Label>PDF 檔案 *</Label>
            <div className="mt-1">
              <Button variant="outline" className="w-full" onClick={() => fileRef.current?.click()}>
                <Upload className="w-4 h-4 mr-2" />
                {pdfFile ? pdfFile.name : "選擇 PDF 檔案"}
              </Button>
              <input ref={fileRef} type="file" accept=".pdf" className="hidden" onChange={e => setPdfFile(e.target.files?.[0] ?? null)} />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>取消</Button>
          <Button onClick={handleSubmit} disabled={isUploading || upload.isPending}>
            {(isUploading || upload.isPending) ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />上傳中...</> : "上傳"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ===== 匯入 JSON Dialog =====
function ImportJsonDialog({ open, onClose, onSuccess }: {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [title, setTitle] = useState("");
  const [year, setYear] = useState("");
  const [category, setCategory] = useState("");
  const [jsonFile, setJsonFile] = useState<File | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const pdfRef = useRef<HTMLInputElement>(null);

  const importMutation = trpc.smartSolveAdmin.importFromJson.useMutation({
    onSuccess: () => {
      onSuccess();
      setTitle(""); setYear(""); setCategory(""); setJsonFile(null); setPdfFile(null);
      setIsUploading(false);
    },
    onError: (e) => { toast.error(e.message); setIsUploading(false); },
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setJsonFile(file);
    if (file && !title) {
      const name = file.name.replace(/\.json$/i, '').replace(/_/g, ' ');
      setTitle(name);
    }
  };

  const handleSubmit = async () => {
    if (!jsonFile) return toast.error("請選擇 JSON 檔案");
    setIsUploading(true);
    try {
      const buf = await jsonFile.arrayBuffer();
      const jsonStr = new TextDecoder('utf-8').decode(buf);
      const jsonBase64 = btoa(unescape(encodeURIComponent(jsonStr)));
      // 若有 PDF，轉為 base64
      let pdfBase64: string | undefined;
      let pdfFileName: string | undefined;
      if (pdfFile) {
        const pdfBuf = await pdfFile.arrayBuffer();
        const bytes = new Uint8Array(pdfBuf);
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
        pdfBase64 = btoa(binary);
        pdfFileName = pdfFile.name;
      }
      importMutation.mutate({
        jsonBase64,
        fileName: jsonFile.name,
        titleOverride: title.trim() || undefined,
        year: year ? parseInt(year) : undefined,
        category: category.trim() || undefined,
        pdfBase64,
        pdfFileName,
      });
    } catch (e: any) {
      toast.error("轉換失敗：" + e.message);
      setIsUploading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>匯入 JSON 解題書</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            支援 ibrain.smart_book.local_package.v1 格式，直接匯入場次與題目，不需要 AI 拆 PDF
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div>
            <Label>JSON 檔案 *</Label>
            <div className="mt-1">
              <Button variant="outline" className="w-full" onClick={() => fileRef.current?.click()}>
                <FileJson className="w-4 h-4 mr-2" />
                {jsonFile ? jsonFile.name : "選擇 JSON 檔案"}
              </Button>
              <input ref={fileRef} type="file" accept=".json" className="hidden" onChange={handleFileChange} />
            </div>
            {jsonFile && (
              <p className="text-xs text-muted-foreground mt-1">
                檔案大小：{(jsonFile.size / 1024 / 1024).toFixed(2)} MB
              </p>
            )}
          </div>
          <div>
            <Label>解題書名稱（留空則使用 JSON 內的標題）</Label>
            <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="如：114年公務員考試解題全攻略" className="mt-1" />
          </div>
          <div>
            <Label>年份</Label>
            <Input value={year} onChange={e => setYear(e.target.value)} placeholder="如：114" type="number" className="mt-1" />
          </div>
          <div>
            <Label>PDF 檔案（可選，供學生對照閱讀）</Label>
            <div className="mt-1">
              <Button variant="outline" className="w-full" onClick={() => pdfRef.current?.click()}>
                <FileText className="w-4 h-4 mr-2" />
                {pdfFile ? pdfFile.name : "選擇 PDF 檔案（可選）"}
              </Button>
              <input ref={pdfRef} type="file" accept=".pdf" className="hidden" onChange={e => setPdfFile(e.target.files?.[0] ?? null)} />
            </div>
            {pdfFile && (
              <p className="text-xs text-muted-foreground mt-1">
                PDF 大小：{(pdfFile.size / 1024 / 1024).toFixed(2)} MB
              </p>
            )}
          </div>
          <div>
            <Label>分類（可選）</Label>
            <Input value={category} onChange={e => setCategory(e.target.value)} placeholder="如：中會、刑法" className="mt-1" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>取消</Button>
          <Button onClick={handleSubmit} disabled={isUploading || importMutation.isPending}>
            {(isUploading || importMutation.isPending) ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />匯入中...</> : "開始匯入"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ===== 新增場次 Dialog =====
function AddSessionDialog({ open, onClose, solveBookId, onSuccess }: {
  open: boolean;
  onClose: () => void;
  solveBookId: number;
  onSuccess: () => void;
}) {
  const [title, setTitle] = useState("");
  const [examCategory, setExamCategory] = useState("");
  const [examSubject, setExamSubject] = useState("");
  const [startPage, setStartPage] = useState("");
  const [endPage, setEndPage] = useState("");
  // 拆解 SOP 特性
  const [questionTypeHint, setQuestionTypeHint] = useState<'multiple_choice_only'|'essay_only'|'mixed'|'auto'>('auto');
  const [hasAnswer, setHasAnswer] = useState(true);
  const [hasExplanation, setHasExplanation] = useState(true);
  const [sourceCategory, setSourceCategory] = useState<'university_exam'|'national_exam'|'mixed'|'unknown'>('unknown');
  const [decomposeNotes, setDecomposeNotes] = useState("");

  const addSession = trpc.smartSolveAdmin.addSession.useMutation({
    onSuccess: () => {
      onSuccess();
      setTitle(""); setExamCategory(""); setExamSubject(""); setStartPage(""); setEndPage("");
      setQuestionTypeHint('auto'); setHasAnswer(true); setHasExplanation(true); setSourceCategory('unknown'); setDecomposeNotes("");
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>手動新增場次</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2 max-h-[70vh] overflow-y-auto pr-1">
          <div>
            <Label>場次標題 *</Label>
            <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="如：114年初等考試" className="mt-1" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>類科</Label>
              <Input value={examCategory} onChange={e => setExamCategory(e.target.value)} placeholder="如：會計" className="mt-1" />
            </div>
            <div>
              <Label>科目</Label>
              <Input value={examSubject} onChange={e => setExamSubject(e.target.value)} placeholder="如：會計學大意" className="mt-1" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>起始頁碼 *</Label>
              <Input value={startPage} onChange={e => setStartPage(e.target.value)} type="number" className="mt-1" />
            </div>
            <div>
              <Label>結束頁碼 *</Label>
              <Input value={endPage} onChange={e => setEndPage(e.target.value)} type="number" className="mt-1" />
            </div>
          </div>

          {/* 拆解 SOP 特性 */}
          <div className="border rounded-lg p-3 space-y-3 bg-muted/30">
            <p className="text-sm font-semibold text-foreground">拆解特性設定（幫助 AI 更準確辨識）</p>

            {/* 題型 */}
            <div>
              <Label className="text-xs text-muted-foreground">題型</Label>
              <div className="flex flex-wrap gap-2 mt-1">
                {([
                  { value: 'auto', label: '自動判斷' },
                  { value: 'multiple_choice_only', label: '僅選擇題' },
                  { value: 'essay_only', label: '僅申論題' },
                  { value: 'mixed', label: '選擇+申論' },
                ] as const).map(opt => (
                  <button key={opt.value} type="button"
                    className={`px-3 py-1 rounded-full text-xs border transition-colors ${
                      questionTypeHint === opt.value
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background border-border hover:bg-muted'
                    }`}
                    onClick={() => setQuestionTypeHint(opt.value)}>
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 來源類型 */}
            <div>
              <Label className="text-xs text-muted-foreground">題目來源</Label>
              <div className="flex flex-wrap gap-2 mt-1">
                {([
                  { value: 'unknown', label: '不明' },
                  { value: 'university_exam', label: '大學考試（研所等）' },
                  { value: 'national_exam', label: '國考（初等/高考等）' },
                  { value: 'mixed', label: '混合' },
                ] as const).map(opt => (
                  <button key={opt.value} type="button"
                    className={`px-3 py-1 rounded-full text-xs border transition-colors ${
                      sourceCategory === opt.value
                        ? 'bg-blue-500 text-white border-blue-500'
                        : 'bg-background border-border hover:bg-muted'
                    }`}
                    onClick={() => setSourceCategory(opt.value)}>
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 有無答案 / 有無解析 */}
            <div className="flex gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={hasAnswer} onChange={e => setHasAnswer(e.target.checked)} className="w-4 h-4" />
                <span className="text-sm">有答案</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={hasExplanation} onChange={e => setHasExplanation(e.target.checked)} className="w-4 h-4" />
                <span className="text-sm">有解析</span>
              </label>
            </div>

            {/* 額外備註 */}
            <div>
              <Label className="text-xs text-muted-foreground">額外備註（給 AI 的提示，可留空）</Label>
              <Input value={decomposeNotes} onChange={e => setDecomposeNotes(e.target.value)}
                placeholder="如：這本書的答案在題目左側，解析在題目下方"
                className="mt-1" />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>取消</Button>
          <Button onClick={() => {
            if (!title.trim()) return toast.error("請輸入場次標題");
            if (!startPage || !endPage) return toast.error("請輸入頁碼範圍");
            addSession.mutate({
              solveBookId,
              title: title.trim(),
              examCategory: examCategory || undefined,
              examSubject: examSubject || undefined,
              startPage: parseInt(startPage),
              endPage: parseInt(endPage),
              questionTypeHint,
              hasAnswer,
              hasExplanation,
              sourceCategory,
              decomposeNotes: decomposeNotes || undefined,
            });
          }} disabled={addSession.isPending}>
            {addSession.isPending ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />新增中...</> : "新增"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SmartSolveJsonImportDialog({ open, onClose, solveBookId, sessions, onSuccess }: {
  open: boolean;
  onClose: () => void;
  solveBookId: number;
  sessions: any[];
  onSuccess: (sessionId: number) => void;
}) {
  const [fileName, setFileName] = useState("");
  const [questions, setQuestions] = useState<LocalSmartSolveQuestion[]>([]);
  const [targetMode, setTargetMode] = useState<"auto" | "new" | "existing">(sessions.length > 0 ? "auto" : "new");
  const [sessionId, setSessionId] = useState("");
  const [newSessionTitle, setNewSessionTitle] = useState("");
  const [replaceExisting, setReplaceExisting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (sessions.length > 0) {
      setTargetMode("auto");
      setSessionId((current) => current || String(sessions[0].id));
    } else {
      setTargetMode("new");
      setSessionId("");
    }
  }, [open, sessions]);

  const stats = useMemo(() => {
    const multipleChoice = questions.filter((question) => countLocalOptions(question.options) >= 2).length;
    const essay = questions.length - multipleChoice;
    const missingAnswer = questions.filter((question) => countLocalOptions(question.options) >= 2 && !question.answer && !question.correctAnswer).length;
    const pages = questions
      .map((question) => question.pdfPage ?? question.source_page ?? question.source_page_start ?? question.source_page_end)
      .filter((page): page is number => typeof page === "number");
    return {
      total: questions.length,
      multipleChoice,
      essay,
      missingAnswer,
      minPage: pages.length ? Math.min(...pages) : 1,
      maxPage: pages.length ? Math.max(...pages) : 1,
    };
  }, [questions]);

  const importMutation = trpc.smartSolveAdmin.importLocalQuestions.useMutation({
    onSuccess: (result) => onSuccess(result.sessionId),
    onError: (error) => toast.error(`匯入失敗：${error.message}`),
  });

  const handleFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ""));
        const extracted = extractLocalSmartSolveQuestions(parsed);
        if (extracted.length === 0) {
          toast.error("這個 JSON 找不到 questions 陣列");
          return;
        }
        setFileName(file.name);
        setQuestions(extracted);
        setNewSessionTitle((current) => current || file.name.replace(/\.json$/i, ""));
        toast.success(`已讀取 ${extracted.length} 題`);
      } catch (error) {
        toast.error(`JSON 解析失敗：${error instanceof Error ? error.message : "未知錯誤"}`);
      }
    };
    reader.readAsText(file, "utf-8");
  };

  const submit = () => {
    if (questions.length === 0) return toast.error("請先選擇 JSON 檔");
    if (targetMode === "auto" && sessions.length === 0) return toast.error("目前沒有場次，請先建立目錄場次或改用建立新場次");
    if (targetMode === "existing" && !sessionId) return toast.error("請選擇要匯入的場次");
    if (targetMode === "new" && !newSessionTitle.trim()) return toast.error("請輸入新場次名稱");

    importMutation.mutate({
      solveBookId,
      sessionId: targetMode === "existing" ? Number(sessionId) : null,
      autoSplitByPage: targetMode === "auto",
      createSession: targetMode === "new" ? {
        title: newSessionTitle.trim(),
        startPage: stats.minPage,
        endPage: stats.maxPage,
      } : null,
      replaceExisting,
      questions,
    });
  };

  return (
    <Dialog open={open} onOpenChange={(value) => !value && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileJson className="w-5 h-5" />
            匯入本機分析 JSON
          </DialogTitle>
          <DialogDescription>
            將本機 OCR 分析出的 questions.json 匯入這本解題書，可依目錄頁碼自動分配到場次。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-2">
          <div className="border rounded-lg p-4">
            <Label>JSON 檔案</Label>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <Input
                type="file"
                accept=".json,application/json"
                className="max-w-sm"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) handleFile(file);
                }}
              />
              {fileName && <Badge variant="outline">{fileName}</Badge>}
            </div>
            {questions.length > 0 && (
              <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
                <div className="rounded border p-2">總題數：{stats.total}</div>
                <div className="rounded border p-2">選擇題：{stats.multipleChoice}</div>
                <div className="rounded border p-2">申論題：{stats.essay}</div>
                <div className="rounded border p-2">缺答案：{stats.missingAnswer}</div>
              </div>
            )}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <Label>匯入位置</Label>
              <Select value={targetMode} onValueChange={(value) => setTargetMode(value as "auto" | "new" | "existing")}>
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto" disabled={sessions.length === 0}>依目錄頁碼自動分配</SelectItem>
                  <SelectItem value="new">建立新場次</SelectItem>
                  <SelectItem value="existing" disabled={sessions.length === 0}>匯入既有場次</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {targetMode === "auto" ? (
              <div className="rounded border bg-muted/40 p-3 text-sm text-muted-foreground">
                會依每題頁碼自動分到現有目錄場次。請先確認每個場次都有正確的開始頁與結束頁。
              </div>
            ) : targetMode === "existing" ? (
              <div>
                <Label>場次</Label>
                <Select value={sessionId} onValueChange={setSessionId}>
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="選擇場次" />
                  </SelectTrigger>
                  <SelectContent>
                    {sessions.map((session) => (
                      <SelectItem key={session.id} value={String(session.id)}>
                        {session.title} {session.questionCount ? `(${session.questionCount} 題)` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div>
                <Label>新場次名稱</Label>
                <Input
                  className="mt-1"
                  value={newSessionTitle}
                  onChange={(event) => setNewSessionTitle(event.target.value)}
                  placeholder="例如：114 年初等考試會計學大意"
                />
              </div>
            )}
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={replaceExisting}
              onChange={(event) => setReplaceExisting(event.target.checked)}
            />
            匯入前先清空此場次既有題目
          </label>

          {questions.length > 0 && (
            <div className="border rounded-lg p-4 bg-muted/30">
              <div className="text-sm font-medium mb-2">預覽前 3 題</div>
              <div className="space-y-2 text-sm">
                {questions.slice(0, 3).map((question, index) => (
                  <div key={index} className="rounded border bg-background p-2">
                    <div className="font-medium line-clamp-2">
                      {question.question_number ?? question.questionNo ?? index + 1}. {question.question ?? question.questionText ?? question.raw_text ?? "(無題目文字)"}
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      {countLocalOptions(question.options) >= 2 ? "選擇題" : "申論題"}
                      {" · "}
                      頁碼 {question.pdfPage ?? question.source_page ?? question.source_page_start ?? "-"}
                      {(question.sourceLabel || question.source_label || question.sourceTag || question.source_tag) ? ` · ${(question.sourceLabel || question.source_label || question.sourceTag || question.source_tag)}` : ""}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>取消</Button>
          <Button onClick={submit} disabled={importMutation.isPending}>
            {importMutation.isPending ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />匯入中...</> : "開始匯入"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ===== 新增題目 Dialog =====
function AddQuestionDialog({ open, onClose, sessionId, onSuccess }: {
  open: boolean;
  onClose: () => void;
  sessionId: number;
  onSuccess: () => void;
}) {
  const [questionType, setQuestionType] = useState<"multiple_choice" | "essay">("multiple_choice");
  const [questionText, setQuestionText] = useState("");
  const [optionA, setOptionA] = useState("");
  const [optionB, setOptionB] = useState("");
  const [optionC, setOptionC] = useState("");
  const [optionD, setOptionD] = useState("");
  const [correctAnswer, setCorrectAnswer] = useState("");
  const [explanation, setExplanation] = useState("");
  const [modelAnswer, setModelAnswer] = useState("");
  const [practicalNote, setPracticalNote] = useState("");
  // 貼上截圖選擇對話框
  const [addPasteChoice, setAddPasteChoice] = useState<{ field: string; base64: string } | null>(null);
  const [addOcrTarget, setAddOcrTarget] = useState<string | null>(null);

  const imageOcr = trpc.smartSolveAdmin.imageOcr.useMutation({
    onSuccess: (data) => {
      if (!addOcrTarget) return;
      const setText = {
        questionText: setQuestionText,
        optionA: setOptionA,
        optionB: setOptionB,
        optionC: setOptionC,
        optionD: setOptionD,
        explanation: setExplanation,
        modelAnswer: setModelAnswer,
        practicalNote: setPracticalNote,
      }[addOcrTarget];
      if (setText) setText((prev: string) => prev + data.text);
      setAddOcrTarget(null);
      toast.success("辨識完成！排版已保留。");
    },
    onError: (e) => { toast.error(e.message); setAddOcrTarget(null); },
  });

  const handleAddPaste = (field: string, e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        e.preventDefault();
        const file = item.getAsFile();
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          const base64 = ev.target?.result as string;
          setAddPasteChoice({ field, base64 });
        };
        reader.readAsDataURL(file);
        return;
      }
    }
  };

  // 用於插入圖片到欄位的輔助函式
  const insertImgToField = (field: string, base64: string) => {
    const imgHtml = `<img src="${base64}" style="max-width:100%;" />`;
    const setText = {
      questionText: setQuestionText,
      explanation: setExplanation,
      modelAnswer: setModelAnswer,
    }[field];
    if (setText) setText((prev: string) => prev + imgHtml);
    else {
      // 選項欄位用純文字，不支援 HTML
      const setTextPlain = { optionA: setOptionA, optionB: setOptionB, optionC: setOptionC, optionD: setOptionD }[field];
      if (setTextPlain) toast.info("選項欄位不支援插入圖片，請使用辨識文字");
    }
  };

  const addQuestion = trpc.smartSolveAdmin.addQuestion.useMutation({
    onSuccess: () => {
      onSuccess();
      setQuestionText(""); setOptionA(""); setOptionB(""); setOptionC(""); setOptionD(""); setCorrectAnswer(""); setExplanation(""); setModelAnswer(""); setPracticalNote("");
    },
    onError: (e) => toast.error(e.message),
  });

  // 輔助函式：將欄位名轉為提示文字
  const fieldLabel = (f: string) => ({ questionText: "題目文字", optionA: "選項A", optionB: "選項B", optionC: "選項C", optionD: "選項D", explanation: "解析", modelAnswer: "擬答（標準答案）", practicalNote: "實務怎麼說" }[f] ?? f);

  return (
    <>
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>新增題目</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div>
            <Label>題型</Label>
            <Select value={questionType} onValueChange={(v) => setQuestionType(v as any)}>
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="multiple_choice">選擇題</SelectItem>
                <SelectItem value="essay">申論題</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {/* 題目文字 */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <Label>題目文字 *</Label>
              <span className="text-xs text-blue-500 cursor-pointer" onClick={() => document.getElementById('add-qt-paste')?.focus()}>📷 可直接貼上截圖</span>
            </div>
            <div id="add-qt-paste" tabIndex={0} onPaste={(e) => handleAddPaste('questionText', e)} className="outline-none">
              <RichTextEditor content={questionText} onChange={setQuestionText} className="text-sm" />
            </div>
            {addOcrTarget === 'questionText' && imageOcr.isPending && <p className="text-xs text-blue-500 mt-1 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" />辨識中...</p>}
          </div>
          {questionType === "multiple_choice" && (
            <>
              {/* 自動解析選項按鈕 */}
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-muted-foreground">選項</span>
                <button
                  type="button"
                  onClick={() => {
                    const text = questionText.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ');
                    const patterns = [
                      /[（(][Aa][)）]\s*(.+?)(?=[（(][Bb][)）]|$)/s,
                      /[（(][Bb][)）]\s*(.+?)(?=[（(][Cc][)）]|$)/s,
                      /[（(][Cc][)）]\s*(.+?)(?=[（(][Dd][)）]|$)/s,
                      /[（(][Dd][)）]\s*(.+?)(?=[（(][Ee][)）]|$)/s,
                    ];
                    const results = patterns.map(p => {
                      const m = text.match(p);
                      return m ? m[1].trim().replace(/[。，、\s]+$/, '') : '';
                    });
                    if (results[0]) setOptionA(results[0]);
                    if (results[1]) setOptionB(results[1]);
                    if (results[2]) setOptionC(results[2]);
                    if (results[3]) setOptionD(results[3]);
                    const answerMatch = text.match(/答案[：:]*\s*[（(]?([ABCD])[)）]?/i)
                      || text.match(/[（(]([ABCD])[)）]\s*(?:正確|答案|✓|✔)/i);
                    if (answerMatch) setCorrectAnswer(answerMatch[1].toUpperCase());
                    if (results.some(r => r)) toast.success('選項已自動填入！');
                    else toast.error('未找到選項格式，請確認題目文字包含 (A)(B)(C)(D)');
                  }}
                  className="text-xs text-blue-600 hover:text-blue-800 flex items-center gap-1 px-2 py-1 rounded border border-blue-200 hover:bg-blue-50 transition-colors"
                >
                  🔍 從題目自動解析選項
                </button>
              </div>
              {/* 選項 A/B/C/D */}
              {([['optionA','A',optionA,setOptionA],['optionB','B',optionB,setOptionB],['optionC','C',optionC,setOptionC],['optionD','D',optionD,setOptionD]] as [string,string,string,React.Dispatch<React.SetStateAction<string>>][]).map(([field, label, val, setVal]) => (
                <div key={field}>
                  <div className="flex items-center justify-between mb-1">
                    <Label>選項 {label}</Label>
                    <span className="text-xs text-blue-500 cursor-pointer" onClick={() => document.getElementById(`add-${field}-paste`)?.focus()}>📷 可貼上截圖</span>
                  </div>
                  <div id={`add-${field}-paste`} tabIndex={0} onPaste={(e) => handleAddPaste(field, e)} className="outline-none">
                    <Input value={val} onChange={e => setVal(e.target.value)} className="mt-0" />
                  </div>
                  {addOcrTarget === field && imageOcr.isPending && <p className="text-xs text-blue-500 mt-1 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" />辨識中...</p>}
                </div>
              ))}
              <div>
                <Label>正確答案</Label>
                <Select value={correctAnswer} onValueChange={setCorrectAnswer}>
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="選擇正確答案" />
                  </SelectTrigger>
                  <SelectContent>
                    {["A", "B", "C", "D"].map(v => <SelectItem key={v} value={v}>{v}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {/* 解析 */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <Label>解析</Label>
                  <span className="text-xs text-blue-500 cursor-pointer" onClick={() => document.getElementById('add-exp-paste')?.focus()}>📷 可貼上截圖</span>
                </div>
                <div id="add-exp-paste" tabIndex={0} onPaste={(e) => handleAddPaste('explanation', e)} className="outline-none">
                  <RichTextEditor content={explanation} onChange={setExplanation} className="text-sm" />
                </div>
                {addOcrTarget === 'explanation' && imageOcr.isPending && <p className="text-xs text-blue-500 mt-1 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" />辨識中...</p>}
              </div>
            </>
          )}
          {questionType === "essay" && (
            <>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <Label>擬答（標準答案）</Label>
                  <span className="text-xs text-blue-500 cursor-pointer" onClick={() => document.getElementById('add-ma-paste')?.focus()}>📷 可貼上截圖</span>
                </div>
                <div id="add-ma-paste" tabIndex={0} onPaste={(e) => handleAddPaste('modelAnswer', e)} className="outline-none">
                  <RichTextEditor content={modelAnswer} onChange={setModelAnswer} className="text-sm" />
                </div>
                {addOcrTarget === 'modelAnswer' && imageOcr.isPending && <p className="text-xs text-blue-500 mt-1 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" />辨識中...</p>}
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <Label>實務怎麼說</Label>
                  <span className="text-xs text-blue-500 cursor-pointer" onClick={() => document.getElementById('add-pn-paste')?.focus()}>📷 可貼上截圖</span>
                </div>
                <div id="add-pn-paste" tabIndex={0} onPaste={(e) => handleAddPaste('practicalNote', e)} className="outline-none">
                  <RichTextEditor content={practicalNote} onChange={setPracticalNote} className="text-sm" />
                </div>
                {addOcrTarget === 'practicalNote' && imageOcr.isPending && <p className="text-xs text-blue-500 mt-1 flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" />辨識中...</p>}
              </div>
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>取消</Button>
          <Button onClick={() => {
            const plainText = questionText.replace(/<[^>]+>/g, '').trim();
            if (!plainText) return toast.error("請輸入題目文字");
            addQuestion.mutate({
              sessionId,
              questionType,
              questionText,
              optionA: optionA || null,
              optionB: optionB || null,
              optionC: optionC || null,
              optionD: optionD || null,
              correctAnswer: correctAnswer || null,
              explanation: explanation || null,
              modelAnswer: modelAnswer || null,
              practicalNote: practicalNote || null,
            });
          }} disabled={addQuestion.isPending}>
            {addQuestion.isPending ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />新增中...</> : "新增"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {/* 貼上截圖選擇 Dialog */}
    <Dialog open={!!addPasteChoice} onOpenChange={(v) => { if (!v) setAddPasteChoice(null); }}>
      <DialogContent className="max-w-xs">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-blue-600" />
            選擇貼上方式
          </DialogTitle>
        </DialogHeader>
        {addPasteChoice && (
          <div className="space-y-3">
            <div className="rounded-lg overflow-hidden border border-gray-200 max-h-32">
              <img src={addPasteChoice.base64} alt="截圖預覽" className="w-full object-contain" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => {
                  const { field, base64 } = addPasteChoice!;
                  setAddPasteChoice(null);
                  insertImgToField(field, base64);
                  toast.success("圖片已插入");
                }}
                className="flex flex-col items-center gap-2 p-4 rounded-lg border-2 border-green-200 hover:border-green-400 hover:bg-green-50 transition-colors"
              >
                <span className="text-2xl">🖼️</span>
                <span className="text-sm font-medium">插入圖片</span>
                <span className="text-xs text-muted-foreground text-center">圖片直接嵌入內容</span>
              </button>
              <button
                onClick={() => {
                  const { field, base64 } = addPasteChoice!;
                  setAddPasteChoice(null);
                  setAddOcrTarget(field);
                  imageOcr.mutate({ imageBase64: base64, hint: fieldLabel(field) });
                }}
                className="flex flex-col items-center gap-2 p-4 rounded-lg border-2 border-blue-200 hover:border-blue-400 hover:bg-blue-50 transition-colors"
              >
                <span className="text-2xl">🔤</span>
                <span className="text-sm font-medium">辨識文字</span>
                <span className="text-xs text-muted-foreground text-center">AI OCR 轉成文字</span>
              </button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
    </>
  );
}

// ===== 編輯題目 Dialog =====
function EditQuestionDialog({ open, question, onClose, onSave, isPending }: {
  open: boolean;
  question: any;
  onClose: () => void;
  onSave: (data: any) => void;
  isPending: boolean;
}) {
  const [questionType, setQuestionType] = useState<"multiple_choice" | "essay">(question.questionType ?? "multiple_choice");
  const [questionText, setQuestionText] = useState(question.questionText ?? "");
  const [optionA, setOptionA] = useState(question.optionA ?? "");
  const [optionB, setOptionB] = useState(question.optionB ?? "");
  const [optionC, setOptionC] = useState(question.optionC ?? "");
  const [optionD, setOptionD] = useState(question.optionD ?? "");
  const [correctAnswer, setCorrectAnswer] = useState(question.correctAnswer ?? "");
  const [explanation, setExplanation] = useState(question.explanation ?? "");
  const [modelAnswer, setModelAnswer] = useState(question.modelAnswer ?? "");

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>編輯題目</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          {/* 題型切換 */}
          <div>
            <Label>題型</Label>
            <div className="flex gap-2 mt-1">
              <button
                onClick={() => setQuestionType("multiple_choice")}
                className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-all ${
                  questionType === "multiple_choice"
                    ? "bg-primary text-primary-foreground border-primary"
                    : "border-border hover:border-primary/50"
                }`}
              >
                選擇題
              </button>
              <button
                onClick={() => setQuestionType("essay")}
                className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-all ${
                  questionType === "essay"
                    ? "bg-primary text-primary-foreground border-primary"
                    : "border-border hover:border-primary/50"
                }`}
              >
                申論題
              </button>
            </div>
            {questionType !== question.questionType && (
              <p className="text-xs text-orange-600 mt-1">⚠️ 題型已變更，儲存後將更新顯示方式</p>
            )}
          </div>
          <div>
            <Label>題目文字</Label>
            <Textarea value={questionText} onChange={e => setQuestionText(e.target.value)} rows={3} className="mt-1" />
          </div>
          {questionType === "multiple_choice" && (
            <>
              {/* 自動解析選項按鈕 */}
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-muted-foreground">選項</span>
                <button
                  type="button"
                  onClick={() => {
                    // 從題目文字解析 (A)...(B)...(C)...(D)... 格式
                    const text = questionText.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ');
                    // 支援 (A) 或 A. 格式
                    const patterns = [
                      /[（(][Aa][)）]\s*(.+?)(?=[（(][Bb][)）]|$)/s,
                      /[（(][Bb][)）]\s*(.+?)(?=[（(][Cc][)）]|$)/s,
                      /[（(][Cc][)）]\s*(.+?)(?=[（(][Dd][)）]|$)/s,
                      /[（(][Dd][)）]\s*(.+?)(?=[（(][Ee][)）]|$)/s,
                    ];
                    const results = patterns.map(p => {
                      const m = text.match(p);
                      return m ? m[1].trim().replace(/[。，、\s]+$/, '') : '';
                    });
                    if (results[0]) { setOptionA(results[0]); }
                    if (results[1]) { setOptionB(results[1]); }
                    if (results[2]) { setOptionC(results[2]); }
                    if (results[3]) { setOptionD(results[3]); }
                    // 自動偵測正確答案（題目中以粗體或括號標記的選項）
                    const answerMatch = text.match(/答案[：:]*\s*[（(]?([ABCD])[)）]?/i)
                      || text.match(/[（(]([ABCD])[)）]\s*(?:正確|答案|✓|✔)/i);
                    if (answerMatch) setCorrectAnswer(answerMatch[1].toUpperCase());
                    if (results.some(r => r)) toast.success('選項已自動填入！');
                    else toast.error('未找到選項格式，請確認題目文字包含 (A)(B)(C)(D)');
                  }}
                  className="text-xs text-blue-600 hover:text-blue-800 flex items-center gap-1 px-2 py-1 rounded border border-blue-200 hover:bg-blue-50 transition-colors"
                >
                  🔍 從題目自動解析選項
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>選項 A</Label><Input value={optionA} onChange={e => setOptionA(e.target.value)} className="mt-1" /></div>
                <div><Label>選項 B</Label><Input value={optionB} onChange={e => setOptionB(e.target.value)} className="mt-1" /></div>
                <div><Label>選項 C</Label><Input value={optionC} onChange={e => setOptionC(e.target.value)} className="mt-1" /></div>
                <div><Label>選項 D</Label><Input value={optionD} onChange={e => setOptionD(e.target.value)} className="mt-1" /></div>
              </div>
              <div>
                <Label>正確答案</Label>
                <Select value={correctAnswer} onValueChange={setCorrectAnswer}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["A", "B", "C", "D"].map(v => <SelectItem key={v} value={v}>{v}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>解析</Label>
                <Textarea value={explanation} onChange={e => setExplanation(e.target.value)} rows={2} className="mt-1" />
              </div>
            </>
          )}
          {questionType === "essay" && (
            <div>
              <Label>擬答（標準答案）</Label>
              <Textarea value={modelAnswer} onChange={e => setModelAnswer(e.target.value)} rows={4} className="mt-1" placeholder="輸入擬答（標準答案），學生作答後可看到" />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>取消</Button>
          <Button onClick={() => onSave({
            questionType,
            questionText,
            optionA: optionA || null,
            optionB: optionB || null,
            optionC: optionC || null,
            optionD: optionD || null,
            correctAnswer: correctAnswer || null,
            explanation: explanation || null,
            modelAnswer: modelAnswer || null,
          })} disabled={isPending}>
            {isPending ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />儲存中...</> : "儲存"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ===== 關聯教科書編輯器（搜尋選書 + 已關聯 tag）=====
function BookRelationEditor({
  solveBookId,
  bookRelations,
  smartBooks,
  onAdd,
  onRemove,
}: {
  solveBookId: number;
  bookRelations: number[];
  smartBooks: Array<{ id: number; title: string; author: string | null }>;
  onAdd: (smartBookId: number) => void;
  onRemove: (smartBookId: number) => void;
}) {
  const [search, setSearch] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);

  const linkedBooks = smartBooks.filter(sb => bookRelations.includes(sb.id));
  const unlinkedBooks = smartBooks.filter(sb => !bookRelations.includes(sb.id));
  const filtered = unlinkedBooks.filter(sb =>
    sb.title.toLowerCase().includes(search.toLowerCase()) ||
    (sb.author ?? "").toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="mt-2">
      <p className="text-xs font-medium text-muted-foreground mb-1">關聯教科書：</p>
      {/* 已關聯的書本 tag */}
      <div className="flex flex-wrap gap-1 mb-2">
        {linkedBooks.length === 0 && (
          <span className="text-xs text-muted-foreground">尚未關聯任何教科書</span>
        )}
        {linkedBooks.map(sb => (
          <span
            key={sb.id}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-primary text-primary-foreground"
          >
            {sb.title}
            <button
              onClick={() => onRemove(sb.id)}
              className="ml-0.5 hover:opacity-70 font-bold"
              title="移除關聯"
            >×</button>
          </span>
        ))}
      </div>
      {/* 搜尋新增 */}
      <div className="relative w-64">
        <Input
          placeholder="搜尋書名新增關聯..."
          value={search}
          onChange={e => { setSearch(e.target.value); setShowDropdown(true); }}
          onFocus={() => setShowDropdown(true)}
          onBlur={() => setTimeout(() => setShowDropdown(false), 150)}
          className="h-7 text-xs"
        />
        {showDropdown && search && filtered.length > 0 && (
          <div className="absolute z-50 top-full left-0 mt-1 w-full max-h-48 overflow-y-auto bg-popover border rounded shadow-md">
            {filtered.slice(0, 20).map(sb => (
              <button
                key={sb.id}
                className="w-full text-left px-3 py-1.5 text-xs hover:bg-accent"
                onMouseDown={() => { onAdd(sb.id); setSearch(""); setShowDropdown(false); }}
              >
                {sb.title}{sb.author ? ` (${sb.author})` : ""}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
