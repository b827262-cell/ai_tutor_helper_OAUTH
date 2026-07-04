import React, { useState, useRef, useEffect, useCallback, Suspense } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { compressImage } from "@/lib/compressImage";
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
import { Checkbox } from "@/components/ui/checkbox";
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
  Settings,
  Eye,
  EyeOff,
  Link,
  Link2,
  CheckCircle,
  XCircle,
  Loader2,
  FileText,
  FileJson,
  Lock,
  Unlock,
  GripVertical,
  Scissors,
  Sparkles,
  ChevronDown,
  MessageSquare,
  BookOpenCheck,
  Pencil,
  FolderOpen,
  Tag,
  Palette,
  Languages,
  ArrowUp,
  ArrowDown,
  Zap,
  Camera,
  X,
  Search,
  MapPin,
  Eraser,
  ArrowUpDown,
  Copy,
} from "lucide-react";
import { stripOptionPrefix } from "@/lib/stripOptionPrefix";
import ImageEditDialog from "@/components/ImageEditDialog";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";

import { LOCAL_IMPORT_PAGE_CHUNK_SIZE } from "./AdminSmartBooksTypes";
import { ChapterJsonImportDialog, ChapterEditor } from "./AdminSmartBooksChapterEditor";
const PdfViewer = React.lazy(() => import("@/components/PdfViewer"));

export function BookEditor({ bookId, onBack }: { bookId: number; onBack: () => void }) {
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const { data, isLoading, refetch } = trpc.smartBookAdmin.getById.useQuery({ id: bookId });
  const [showChapterImportDialog, setShowChapterImportDialog] = useState(false);
  const importLocalPackage = trpc.smartBookAdmin.importLocalPackage.useMutation({
    onSuccess: (result, variables) => {
      utils.smartBookAdmin.getById.invalidate({ id: bookId });
      utils.smartBookAdmin.list.invalidate();
      refetch();
      if (variables.suppressImportToast) return;
      setShowChapterImportDialog(false);
      toast.success(`已匯入 ${result.importedChapters} 個章節/小節、${result.importedPages} 頁原文、${result.importedPreparedAids ?? 0} 個預生成重點`);
    },
    onError: (err) => toast.error(`匯入失敗：${err.message}`),
  });
  const reprocess = trpc.smartBookAdmin.reprocess.useMutation({
    onSuccess: () => {
      toast.success("已重新處理，請稍後重新整理");
      setTimeout(() => refetch(), 5000);
    },
  });
  const buildPageIndex = trpc.smartBookAdmin.buildPageIndex.useMutation({
    onSuccess: () => {
      toast.success('已開始建立頁面索引，PDF 較大時需幾分鐘，完成後可使用「一鍵提取原文」');
      setTimeout(() => refetch(), 3000);
    },
    onError: (err) => toast.error('建立頁面索引失敗：' + err.message),
  });
  const startRecalcJobMutation2 = trpc.smartBookAdmin.startRecalcJob.useMutation({
    onError: (err) => toast.error('換算節頁碼失敗：' + err.message),
  });
  const fixSectionTitlePrefixes = trpc.smartBookAdmin.fixSectionTitlePrefixes.useMutation({
    onSuccess: (r) => {
      if (r.fixedCount > 0) {
        toast.success(`清除完成：${r.fixedCount} 個節名稱已移除章號前綴`);
        refetch();
      } else {
        toast.info('沒有發現需要清除的章號前綴');
      }
    },
    onError: (err) => toast.error('清除失敗：' + err.message),
  });
  const [recalcJobRunning2, setRecalcJobRunning2] = useState(false);
  const [recalcResult, setRecalcResult] = useState<{ fixedCount: number; notFoundCount: number; total: number } | null>(null);
  const [showRecalcResult, setShowRecalcResult] = useState(false);
  const [showRecalcDialog, setShowRecalcDialog] = useState(false); // 換算前詢問起始頁對話框
  const [recalcContentStartPage, setRecalcContentStartPage] = useState<string>(''); // 手動輸入內容起始頁
  const recalcJobStatus2 = trpc.smartBookAdmin.getRecalcJobStatus.useQuery(
    { id: bookId },
    { enabled: recalcJobRunning2, refetchInterval: recalcJobRunning2 ? 3000 : false }
  );
  useEffect(() => {
    if (!recalcJobRunning2 || !recalcJobStatus2.data) return;
    const { isDone, isFailed, message } = recalcJobStatus2.data;
    utils.smartBookAdmin.getById.invalidate({ id: bookId });
    if (isDone || isFailed) {
      setRecalcJobRunning2(false);
      if (isDone) {
        // 解析 RECALC_DONE: 結果
        if (message.startsWith('RECALC_DONE:')) {
          try {
            const parsed = JSON.parse(message.slice('RECALC_DONE:'.length));
            setRecalcResult(parsed);
            setShowRecalcResult(true);
            toast.success(`節頁碼換算完成！成功 ${parsed.fixedCount} 個，未找到 ${parsed.notFoundCount} 個`);
          } catch {
            toast.success('節頁碼換算完成！');
          }
        } else {
          toast.success(`節頁碼換算完成！${message}`);
        }
      } else {
        toast.error(`換算節頁碼失敗：${message}`);
      }
    }
  }, [recalcJobStatus2.data, recalcJobRunning2]);
  const recalcSectionPages = {
    isPending: recalcJobRunning2 || startRecalcJobMutation2.isPending,
    mutate: (input: { id: number; chapterId?: number; overrideStart?: number; overrideEnd?: number; manualContentStartPage?: number }) => {
      startRecalcJobMutation2.mutate(input, {
        onSuccess: () => { setRecalcJobRunning2(true); toast.info('已開始換算節頁碼（背景執行），請稍候...'); },
      });
    },
    mutateAsync: async (input: { id: number; chapterId?: number; overrideStart?: number; overrideEnd?: number; manualContentStartPage?: number }) => {
      await startRecalcJobMutation2.mutateAsync(input);
      setRecalcJobRunning2(true);
      return { fixedCount: 0, notFoundCount: 0, total: 0 };
    },
  };
  const [batchResult, setBatchResult] = useState<{ processed: number; skipped: number; failed: number; results: any[] } | null>(null);
  const [showBatchResult, setShowBatchResult] = useState(false);
  const batchReSplit = trpc.smartBookAdmin.batchReSplitChapters.useMutation({
    onSuccess: (result) => {
      utils.smartBookAdmin.getById.invalidate({ id: bookId });
      if (result.processed > 0) {
        toast.success(`重新拆分完成！成功 ${result.processed} 個章節${result.failed > 0 ? `，${result.failed} 個失敗` : ""}`);
      } else {
        toast.info("沒有已拆分的章節需要重新處理");
      }
    },
    onError: (err) => toast.error("重新拆分失敗：" + err.message),
  });
  const batchSplit = trpc.smartBookAdmin.batchSplitChapters.useMutation({
    onSuccess: (result) => {
      utils.smartBookAdmin.getById.invalidate({ id: bookId });
      setBatchResult(result);
      setShowBatchResult(true);
      if (result.processed > 0) {
        toast.success(`批次拆分完成！成功 ${result.processed} 個章節${
          result.failed > 0 ? `，${result.failed} 個失敗` : ""
        }`);
      } else {
        toast.info("所有章節已拆分完成，無需重複處理");
      }
    },
    onError: (err) => toast.error("批次拆分失敗：" + err.message),
  });
  const adjustChapterPages = trpc.smartBookAdmin.adjustChapterPages.useMutation({
    onSuccess: (result) => {
      const newOffset = result.newOffset ?? 0;
      const pdfPage1 = 1 - newOffset;
      toast.success(`頁碼已設定：PDF第1頁 = 書本第${pdfPage1}頁（${result.affected} 個章節）`);
      refetch();
    },
    onError: () => toast.error("調整失敗"),
  });

  // 批次生成 Q&A
  const [showBatchQADialog, setShowBatchQADialog] = useState(false);
  const [showBookQAManager, setShowBookQAManager] = useState(false);
  const [qaManagerSearch, setQAManagerSearch] = useState('');
  const [qaManagerEditId, setQAManagerEditId] = useState<number | null>(null);
  const [qaManagerEditQ, setQAManagerEditQ] = useState('');
  const [qaManagerEditA, setQAManagerEditA] = useState('');
  const { data: allBookQAData, refetch: refetchAllBookQA } = trpc.smartBookAdmin.getChapterQA.useQuery(
    { bookId, chapterId: 0 },
    { enabled: showBookQAManager }
  );
  const updateQA = trpc.smartBookAdmin.updateQA.useMutation({ onSuccess: () => refetchAllBookQA() });
  const deleteQAItem = trpc.smartBookAdmin.deleteQA.useMutation({ onSuccess: () => refetchAllBookQA() });
  const addQAItem = trpc.smartBookAdmin.addQA.useMutation({ onSuccess: () => refetchAllBookQA() });
  const [newQAQ, setNewQAQ] = useState('');
  const [newQAA, setNewQAA] = useState('');
  const [newQAChapterId, setNewQAChapterId] = useState<number | null>(null);
  const [batchQACount, setBatchQACount] = useState(5);
  const [batchQAForce, setBatchQAForce] = useState(false);
  const [batchQAOnlySubChapters, setBatchQAOnlySubChapters] = useState(true);
  const [showBatchQAResult, setShowBatchQAResult] = useState(false);
  const [batchQAResult, setBatchQAResult] = useState<{ total: number; success: number; skipped: number; failed: number } | null>(null);
  // 一鍵全書處理
  const [showOneClickDialog, setShowOneClickDialog] = useState(false);
  // 難度選擇（記住上次選擇）
  const [batchDifficulty, setBatchDifficulty] = useState<'easy' | 'medium' | 'hard' | 'mixed'>(() => {
    return (localStorage.getItem('batchDifficulty') as any) || 'mixed';
  });
  const [batchQuestionsPerChapter, setBatchQuestionsPerChapter] = useState<number>(() => {
    return parseInt(localStorage.getItem('batchQuestionsPerChapter') || '5', 10);
  });

  // 本地標記：剛點擊啟動時設 true，頁面重載後會重置為 false
  const [localRunning, setLocalRunning] = useState(false);
  // 常態查詢進度：頁面載入即查一次，running 時每 3 秒輪詢
  const { data: oneClickProgress, isLoading: isProgressLoading, refetch: refetchOneClickProgress } = trpc.smartBookAdmin.getBatchProcessProgress.useQuery(
    { bookId },
    {
      // 頁面載入即執行一次查詢（enabled 預設 true）
      // running 時每 3 秒輪詢；其他狀態不輪詢
      refetchInterval: (query) => (query.state.data?.status === 'running' ? 3000 : false)
    }
  );
  const isPollingOneClick = localRunning || oneClickProgress?.status === 'running';
  // 顯示浮窗條件：
  // 1. 後端確認 running 狀態
  // 2. 本地剛啟動（等待第一次查詢回來）
  // 3. 頁面載入中（还沒確認是否有任務）且曾經有過 running 記錄→ 用 isProgressLoading 處理
  const showProgressFloat = localRunning || oneClickProgress?.status === 'running';
  useEffect(() => {
    if (oneClickProgress?.status === 'done') {
      setLocalRunning(false);
      toast.success(`一鍵處理完成！拆分 ${oneClickProgress.successSplit ?? 0} 章、知識點 ${oneClickProgress.successLesson} 章、簡答 ${oneClickProgress.successQA} 章、考題 ${oneClickProgress.successQuiz} 章`);
      utils.smartBookAdmin.getById.invalidate({ id: bookId });
    } else if (oneClickProgress?.status === 'cancelled') {
      setLocalRunning(false);
      toast.warning('一鍵處理已終止');
    }
  }, [oneClickProgress?.status]);
  const batchProcessBook = trpc.smartBookAdmin.batchProcessBook.useMutation({
    onSuccess: (data) => {
      setShowOneClickDialog(false);
      setLocalRunning(true);
      refetchOneClickProgress();
      toast.info(data.message);
    },
    onError: (err) => toast.error('一鍵處理失敗：' + err.message),
  });
  const cancelAutoFull = trpc.smartBookAdmin.cancelAutoFull.useMutation({
    onError: (err) => toast.error('停止失敗：' + err.message),
  });
  const cancelBatchProcess = trpc.smartBookAdmin.cancelBatchProcess.useMutation({
    onSuccess: (data) => {
      if (data.success) {
        toast.warning('已發送終止信號，處理將在當前步驟完成後停止');
        refetchOneClickProgress();
      } else {
        toast.error(data.message);
      }
    },
    onError: (err) => toast.error('終止失敗：' + err.message),
  });

  // 進度輯詢
  const [isPollingProgress, setIsPollingProgress] = useState(false);
  const { data: progressData } = trpc.smartBookAdmin.getBatchQAProgress.useQuery(
    { bookId },
    { enabled: isPollingProgress, refetchInterval: isPollingProgress ? 2000 : false }
  );
  const batchGenerateQA = trpc.smartBookAdmin.batchGenerateQA.useMutation({
    onMutate: () => setIsPollingProgress(true),
    onSuccess: (data) => {
      setIsPollingProgress(false);
      setBatchQAResult(data);
      setShowBatchQADialog(false);
      setShowBatchQAResult(true);
      utils.smartBookAdmin.getById.invalidate({ id: bookId });
      toast.success(`批次生成完成！成功 ${data.success} 個，跳過 ${data.skipped} 個`);
    },
    onError: (err) => { setIsPollingProgress(false); toast.error("批次生成失敗：" + err.message); },
  });

  // ===== 批次預生成頁面快取 =====
  const [showPageCacheDialog, setShowPageCacheDialog] = useState(false);
  const [pageCacheForce, setPageCacheForce] = useState(false);
  const [pageCacheStartPage, setPageCacheStartPage] = useState(1);
  const [pageCacheEndPage, setPageCacheEndPage] = useState(0); // 0 = 全書
  // 頁面載入即查一次進度；running 時每 2 秒輪詢
  const { data: pageCacheProgress } = trpc.smartBookAdmin.getBatchPageCacheProgress.useQuery(
    { bookId },
    { refetchInterval: (query) => (query.state.data?.status === 'running' ? 2000 : false) }
  );
  const isPollingPageCache = pageCacheProgress?.status === 'running';
  const [_prevPageCacheStatus, setPrevPageCacheStatus] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (pageCacheProgress?.status === 'done' && _prevPageCacheStatus === 'running') {
      toast.success(`頁面快取生成完成！成功 ${pageCacheProgress.success} 頁，跳過 ${pageCacheProgress.skipped} 頁`);
    }
    setPrevPageCacheStatus(pageCacheProgress?.status);
  }, [pageCacheProgress?.status]);
  const batchGeneratePageCache = trpc.smartBookAdmin.batchGeneratePageCache.useMutation({
    onSuccess: () => {
      setShowPageCacheDialog(false);
      toast.info('頁面快取生成已啟動，背景執行中...');
    },
    onError: (err) => toast.error('頁面快取生成失敗：' + err.message),
  });

  // ===== 書本拆頁功能 =====
  const [splitJobId, setSplitJobId] = useState<string | null>(null);
  const [showDeletePdfConfirm, setShowDeletePdfConfirm] = useState(false);
  const [showQuestionBankDialog, setShowQuestionBankDialog] = useState(false);
  const { data: bookPagesSummary, refetch: refetchPagesSummary } = trpc.smartBookAdmin.getBookPagesSummary.useQuery({ bookId });
  const { data: splitProgress } = trpc.smartBookAdmin.getSplitPagesProgress.useQuery(
    { jobId: splitJobId ?? '' },
    { enabled: !!splitJobId, refetchInterval: (query) => (query.state.data?.status === 'running' ? 2000 : false) }
  );
  useEffect(() => {
    if (splitProgress?.status === 'done') {
      setSplitJobId(null);
      refetchPagesSummary();
      toast.success(`拆頁完成！共 ${splitProgress.totalPages} 頁已儲存`);
    } else if (splitProgress?.status === 'error') {
      setSplitJobId(null);
      toast.error('拆頁失敗：' + splitProgress.message);
    }
  }, [splitProgress?.status]);
  const splitBookPagesMutation = trpc.smartBookAdmin.splitBookPages.useMutation({
    onSuccess: (data) => {
      setSplitJobId(data.jobId);
      toast.info('拆頁任務已啟動，請稍候...');
    },
    onError: (err) => toast.error('拆頁失敗：' + err.message),
  });
  const deleteOriginalPdfMutation = trpc.smartBookAdmin.deleteOriginalPdf.useMutation({
    onSuccess: (data) => {
      setShowDeletePdfConfirm(false);
      refetch();
      toast.success(data.message);
    },
    onError: (err) => toast.error('刪除失敗：' + err.message),
  });

  // ===== 上傳 MD 全文 =====
  const [showUploadMdDialog, setShowUploadMdDialog] = useState(false);
  const [uploadMdFiles, setUploadMdFiles] = useState<File[]>([]);
  const [uploadMdPreview, setUploadMdPreview] = useState('');
  const [uploadMdLoading, setUploadMdLoading] = useState(false);

  function handleMdFilesChange(files: FileList | null) {
    if (!files || files.length === 0) return;
    const fileArr = Array.from(files).filter(f =>
      f.name.toLowerCase().endsWith('.zip') ||
      f.name.toLowerCase().endsWith('.md') ||
      f.name.toLowerCase().endsWith('.txt')
    );
    if (fileArr.length === 0) { toast.error('請選擇 .zip、.md 或 .txt 檔案'); return; }
    setUploadMdFiles(fileArr);
    // 預覽：ZIP 不預覽，MD/TXT 顯示前 2000 字
    if (fileArr.length === 1 && !fileArr[0].name.toLowerCase().endsWith('.zip')) {
      fileArr[0].text().then(t => {
        setUploadMdPreview(t.slice(0, 2000) + (t.length > 2000 ? '\n\n...(預覽截斷)' : ''));
      }).catch(() => setUploadMdPreview(''));
    } else if (fileArr.length === 1 && fileArr[0].name.toLowerCase().endsWith('.zip')) {
      setUploadMdPreview(`已選擇 ZIP 檔案：${fileArr[0].name}`);
    } else {
      setUploadMdPreview(`已選擇 ${fileArr.length} 個檔案`);
    }
  }

  async function handleUploadMdSubmit() {
    if (uploadMdFiles.length === 0) { toast.error('請先選擇檔案'); return; }
    setUploadMdLoading(true);
    try {
      // 如果是單一 ZIP，直接上傳；如果是多個 MD/TXT，在前端用 JSZip 打包再上傳
      let fileToUpload: File;
      if (uploadMdFiles.length === 1 && uploadMdFiles[0].name.toLowerCase().endsWith('.zip')) {
        fileToUpload = uploadMdFiles[0];
      } else {
        // 用原生 API 打包成 ZIP
        const JSZip = (await import('jszip')).default;
        const zip = new JSZip();
        for (const f of uploadMdFiles) {
          zip.file(f.name, await f.arrayBuffer());
        }
        const zipBlob = await zip.generateAsync({ type: 'blob' });
        fileToUpload = new File([zipBlob], 'md_pages.zip', { type: 'application/zip' });
      }
      const formData = new FormData();
      formData.append('file', fileToUpload);
      formData.append('bookId', String(bookId));
      const resp = await fetch('/api/upload-md-zip', { method: 'POST', body: formData });
      const result = await resp.json();
      if (!resp.ok) throw new Error(result.error ?? '上傳失敗');
      setShowUploadMdDialog(false);
      setUploadMdFiles([]);
      setUploadMdPreview('');
      refetch();
      toast.success(`MD 全文已更新！共 ${result.charCount?.toLocaleString()} 字，${result.pageCount} 頁索引，舊快取已清除`);
    } catch (e: any) {
      toast.error('上傳失敗：' + e.message);
    } finally {
      setUploadMdLoading(false);
    }
  }

  // ===== 重新生成知識點 =====
  const [showRegenLessonDialog, setShowRegenLessonDialog] = useState(false);
  const [regenLessonCount, setRegenLessonCount] = useState(8);
  const [regenLessonAutoCount, setRegenLessonAutoCount] = useState(false);
  const batchRegenLessonPoints = trpc.lessonPointsAdmin.batchGenerateByBook.useMutation({
    onSuccess: (data) => {
      setShowRegenLessonDialog(false);
      toast.success(`知識點重新生成完成！共生成 ${data.totalGenerated} 個知識點`);
    },
    onError: (e) => toast.error('重新生成失敗：' + e.message),
  });

  // ===== 一鍵全書流程（提取 → 建庫 → 出題）=====
  const [showPipelineDialog, setShowPipelineDialog] = useState(false);
  const [pipelineRunning, setPipelineRunning] = useState(false);
  const [pipelineAbort, setPipelineAbort] = useState(false);
  const pipelineAbortRef = React.useRef(false);
  // 三個步驟的計時
  const [pipelineStepTimes, setPipelineStepTimes] = useState<{ raw: number | null; md: number | null; quiz: number | null }>({ raw: null, md: null, quiz: null });
  const [pipelineTotalTime, setPipelineTotalTime] = useState<number | null>(null);
  // 各步驟進度
  const [pipelineStep, setPipelineStep] = useState<'idle' | 'raw' | 'md' | 'quiz' | 'done'>('idle');
  const [pipelineRawCurrent, setPipelineRawCurrent] = useState(0);
  const [pipelineRawTotal, setPipelineRawTotal] = useState(0);
  const [pipelineMdCurrent, setPipelineMdCurrent] = useState(0);
  const [pipelineMdTotal, setPipelineMdTotal] = useState(0);
  const [pipelineQuizCurrent, setPipelineQuizCurrent] = useState(0);
  const [pipelineQuizTotal, setPipelineQuizTotal] = useState(0);
  const [pipelineQuizChapter, setPipelineQuizChapter] = useState('');
  const [pipelineQuizGenerated, setPipelineQuizGenerated] = useState(0);
  // 即時計時器（秒）
  const [pipelineElapsed, setPipelineElapsed] = useState(0);
  const [pipelineStepElapsed, setPipelineStepElapsed] = useState(0);
  const pipelineStartRef = React.useRef<number>(0);
  const pipelineStepStartRef = React.useRef<number>(0);
  const pipelineTimerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);

  // 啟動計時器
  function startPipelineTimer(stepStart = true) {
    const now = Date.now();
    if (stepStart) pipelineStepStartRef.current = now;
    if (pipelineTimerRef.current) clearInterval(pipelineTimerRef.current);
    pipelineTimerRef.current = setInterval(() => {
      setPipelineElapsed(Math.floor((Date.now() - pipelineStartRef.current) / 1000));
      setPipelineStepElapsed(Math.floor((Date.now() - pipelineStepStartRef.current) / 1000));
    }, 1000);
  }
  function stopPipelineTimer() {
    if (pipelineTimerRef.current) { clearInterval(pipelineTimerRef.current); pipelineTimerRef.current = null; }
  }
  function formatSec(s: number) {
    const m = Math.floor(s / 60); const sec = s % 60;
    return m > 0 ? `${m}分${sec}秒` : `${sec}秒`;
  }

  // 一鍵全書流程出題設定
  const [pipelineQuizMode, setPipelineQuizMode] = useState<'option_swap' | 'variation' | 'both'>('variation');
  const [pipelineDifficulty, setPipelineDifficulty] = useState<'easy' | 'medium' | 'hard' | 'mixed'>('mixed');
  const [pipelineQuestionsPerChapter, setPipelineQuestionsPerChapter] = useState<number>(5);
  // 一鍵全書流程出題類型
  const [pipelineQuizTypes, setPipelineQuizTypes] = useState<{ multiple: boolean; essay: boolean }>(() => {
    const saved = localStorage.getItem('pipelineQuizTypes');
    if (saved) { try { return JSON.parse(saved); } catch {} }
    return { multiple: true, essay: true };
  });
  const [pipelineEssayCountPerChapter, setPipelineEssayCountPerChapter] = useState<number>(() =>
    parseInt(localStorage.getItem('pipelineEssayCountPerChapter') || '3', 10)
  );
  const [pipelineEssayDifficulty, setPipelineEssayDifficulty] = useState<'easy' | 'medium' | 'hard' | 'mixed'>(() =>
    (localStorage.getItem('pipelineEssayDifficulty') as any) || 'mixed'
  );

  const autoGenerateQuizFromMarkdown = trpc.smartBookLearningAdmin.autoGenerateQuizFromMarkdown.useMutation();
  const { data: quizMdProgress, refetch: refetchQuizMdProgress } = trpc.smartBookLearningAdmin.getQuizGenFromMarkdownProgress.useQuery(
    { bookId },
    { enabled: pipelineStep === 'quiz', refetchInterval: pipelineStep === 'quiz' ? 2000 : false }
  );

  // 監聽出題進度
  useEffect(() => {
    if (pipelineStep !== 'quiz' || !quizMdProgress) return;
    setPipelineQuizCurrent(quizMdProgress.current ?? 0);
    setPipelineQuizTotal(quizMdProgress.total ?? 0);
    setPipelineQuizChapter((quizMdProgress as any).currentChapterTitle ?? '');
    setPipelineQuizGenerated((quizMdProgress as any).totalGenerated ?? 0);
    if (quizMdProgress.status === 'done') {
      const stepSec = Math.round((Date.now() - pipelineStepStartRef.current) / 1000);
      setPipelineStepTimes(prev => ({ ...prev, quiz: stepSec }));
      const totalSec = Math.round((Date.now() - pipelineStartRef.current) / 1000);
      setPipelineTotalTime(totalSec);
      stopPipelineTimer();
      setPipelineStep('done');
      setPipelineRunning(false);
      utils.smartBookLearningAdmin.getChapterReviewQuizCounts.invalidate({ bookId });
    }
  }, [quizMdProgress, pipelineStep]);

  async function startFullPipeline() {
    const bookData = data?.book;
    if (!bookData) return;
    const pageIndex = bookData.pageIndex as Array<{ page: number; startChar: number; endChar: number }> | null;
    let allPages: number[];
    if (pageIndex && pageIndex.length > 0) {
      allPages = pageIndex.map((p: any) => p.page);
    } else if (bookData.totalPages && bookData.totalPages > 0) {
      allPages = Array.from({ length: bookData.totalPages }, (_, i) => i + 1);
    } else {
      toast.error('此書本尚未取得頁數，請先確認 PDF 已上傳');
      return;
    }

    pipelineAbortRef.current = false;
    setPipelineAbort(false);
    setPipelineRunning(true);
    setPipelineStep('raw');
    setPipelineStepTimes({ raw: null, md: null, quiz: null });
    setPipelineTotalTime(null);
    setPipelineElapsed(0);
    setPipelineStepElapsed(0);
    pipelineStartRef.current = Date.now();
    pipelineStepStartRef.current = Date.now();
    startPipelineTimer();

    // ===== 步驟1：提取原文 =====
    try {
      const rawResult = await utils.smartBookMarkdown.getRawTextProgress.fetch({ bookId });
      const rawDoneSet = new Set<number>(rawResult?.donePageSet ?? []);
      const rawAlreadyDone = rawDoneSet.size;
      setPipelineRawTotal(allPages.length);
      setPipelineRawCurrent(rawAlreadyDone);
      const book2 = data?.book;
      const hasExtractedText = !!(book2 as any)?.extractedText;
      if (rawAlreadyDone < allPages.length) {
        if (!hasExtractedText) {
          // 沒有 extractedText：根據剩餘頁數決定提取方式
          const rawPendingPages = allPages.filter(p => !rawDoneSet.has(p));
          const BATCH_THRESHOLD = 20; // 剩餘頁數超過此閾値才用批次提取，否則逐頁提取

          if (rawPendingPages.length > BATCH_THRESHOLD) {
            // 剩餘頁數多：用批次提取（一次下載 PDF，背景執行）
            setPipelineRawCurrent(rawAlreadyDone);
            let batchFailed = false;
            try {
              await batchExtractRawText.mutateAsync({ bookId });
            } catch {
              batchFailed = true;
            }
            if (!batchFailed) {
              // 輪詢進度直到完成
              let idleCount = 0;
              while (true) {
                if (pipelineAbortRef.current) { stopPipelineTimer(); setPipelineRunning(false); setPipelineStep('idle'); return; }
                await new Promise(r => setTimeout(r, 2000));
                const prog = await utils.smartBookMarkdown.getBatchExtractProgress.fetch({ bookId });
                const displayProgress = prog.processed && prog.processed > 0 ? rawAlreadyDone + prog.processed : rawAlreadyDone;
                setPipelineRawCurrent(displayProgress);
                if (prog.status === 'done') { setPipelineRawCurrent(allPages.length); break; }
                if (prog.status === 'error') {
                  console.warn('[pipeline] 批次提取失敗，降級到逐頁提取模式');
                  batchFailed = true;
                  break;
                }
                if (prog.status === 'idle') {
                  idleCount++;
                  if (idleCount >= 3) { setPipelineRawCurrent(allPages.length); break; }
                }
              }
            }
            if (batchFailed) {
              // 降級到逐頁提取
              console.warn('[pipeline] 批次失敗，逐頁 fallback');
              const rawResult2 = await utils.smartBookMarkdown.getRawTextProgress.fetch({ bookId });
              const rawDoneSet2 = new Set<number>(rawResult2?.donePageSet ?? []);
              const rawPending2 = allPages.filter(p => !rawDoneSet2.has(p));
              let rawDone2 = rawDoneSet2.size;
              setPipelineRawCurrent(rawDone2);
              const RAW_BATCH2 = 10;
              for (let i = 0; i < rawPending2.length; i += RAW_BATCH2) {
                if (pipelineAbortRef.current) { stopPipelineTimer(); setPipelineRunning(false); setPipelineStep('idle'); return; }
                const batch = rawPending2.slice(i, i + RAW_BATCH2);
                await Promise.all(batch.map(page => buildPageRaw.mutateAsync({ bookId, page }).catch(() => {})));
                rawDone2 += batch.length;
                setPipelineRawCurrent(rawDone2);
              }
            }
          } else {
            // 剩餘頁數少（≤ 20 頁）：直接逐頁提取，避免重新解析整個 PDF
            console.log(`[pipeline] 剩餘 ${rawPendingPages.length} 頁，直接逐頁提取`);
            let rawDone3 = rawAlreadyDone;
            setPipelineRawCurrent(rawDone3);
            const RAW_BATCH3 = 5;
            for (let i = 0; i < rawPendingPages.length; i += RAW_BATCH3) {
              if (pipelineAbortRef.current) { stopPipelineTimer(); setPipelineRunning(false); setPipelineStep('idle'); return; }
              const batch = rawPendingPages.slice(i, i + RAW_BATCH3);
              await Promise.all(batch.map(page => buildPageRaw.mutateAsync({ bookId, page }).catch(() => {})));
              rawDone3 += batch.length;
              setPipelineRawCurrent(rawDone3);
            }
          }
        } else {
          // 有 extractedText：逐頁切割（速度快）
          const rawPending = allPages.filter(p => !rawDoneSet.has(p));
          let rawDone = rawAlreadyDone;
          const RAW_BATCH = 20;
          for (let i = 0; i < rawPending.length; i += RAW_BATCH) {
            if (pipelineAbortRef.current) { stopPipelineTimer(); setPipelineRunning(false); setPipelineStep('idle'); return; }
            const batch = rawPending.slice(i, i + RAW_BATCH);
            await Promise.all(batch.map(page => buildPageRaw.mutateAsync({ bookId, page }).catch(() => {})));
            rawDone += batch.length;
            setPipelineRawCurrent(rawDone);
          }
        }
      }
      const rawStepSec = Math.round((Date.now() - pipelineStepStartRef.current) / 1000);
      setPipelineStepTimes(prev => ({ ...prev, raw: rawStepSec }));
    } catch (e) {
      toast.error('提取原文失敗，流程中止');
      stopPipelineTimer(); setPipelineRunning(false); setPipelineStep('idle'); return;
    }

    if (pipelineAbortRef.current) { stopPipelineTimer(); setPipelineRunning(false); setPipelineStep('idle'); return; }

    // ===== 步驟2：建庫 Markdown =====
    setPipelineStep('md');
    pipelineStepStartRef.current = Date.now();
    setPipelineStepElapsed(0);
    try {
      const mdResult = await utils.smartBookMarkdown.getProgress.fetch({ bookId });
      const mdDoneSet = new Set<number>(mdResult?.donePageSet ?? []);
      const mdPending = allPages.filter(p => !mdDoneSet.has(p));
      const mdAlreadyDone = mdDoneSet.size;
      setPipelineMdTotal(allPages.length);
      setPipelineMdCurrent(mdAlreadyDone);
      let mdDone = mdAlreadyDone;
      for (const page of mdPending) {
        if (pipelineAbortRef.current) { stopPipelineTimer(); setPipelineRunning(false); setPipelineStep('idle'); return; }
        try { await buildPageMd.mutateAsync({ bookId, page }); } catch { /* 單頁失敗不中斷 */ }
        mdDone++;
        setPipelineMdCurrent(mdDone);
      }
      const mdStepSec = Math.round((Date.now() - pipelineStepStartRef.current) / 1000);
      setPipelineStepTimes(prev => ({ ...prev, md: mdStepSec }));
    } catch (e) {
      toast.error('建庫失敗，流程中止');
      stopPipelineTimer(); setPipelineRunning(false); setPipelineStep('idle'); return;
    }

    if (pipelineAbortRef.current) { stopPipelineTimer(); setPipelineRunning(false); setPipelineStep('idle'); return; }

    // ===== 步驟3：出題（後端背景執行，前端主動輪詢等待完成）=====
    setPipelineStep('quiz');
    pipelineStepStartRef.current = Date.now();
    setPipelineStepElapsed(0);
    try {
      // DEBUG: 先查詢章節頁碼與 cache 對應
      try {
        const debugInfo = await utils.smartBookLearningAdmin.debugChapterPages.fetch({ bookId });
        console.log('[DEBUG] bookId:', debugInfo.bookId);
        console.log('[DEBUG] chapters (first 3):', JSON.stringify(debugInfo.chapters.slice(0,3)));
        console.log('[DEBUG] cachePages (first 10):', JSON.stringify(debugInfo.cachePages.slice(0,10)));
        console.log('[DEBUG] allMdBookIds:', JSON.stringify(debugInfo.allMdBookIds));
      } catch (e) { console.log('[DEBUG] error:', e); }

      // 根據出題類型决定要出哪種題
      if (pipelineQuizTypes.multiple) {
        if (pipelineQuizMode === 'both') {
          // 兩者都出：先出變化題，再出換選項，題數各一半
          const halfCount = Math.max(1, Math.floor(pipelineQuestionsPerChapter / 2));
          await autoGenerateQuizFromMarkdown.mutateAsync({ bookId, questionsPerChapter: halfCount, replaceExisting: false, quizMode: 'variation', difficulty: pipelineDifficulty });
          // 第二次呼叫換選項
          await autoGenerateQuizFromMarkdown.mutateAsync({ bookId, questionsPerChapter: halfCount, replaceExisting: false, quizMode: 'option_swap', difficulty: pipelineDifficulty });
        } else {
          await autoGenerateQuizFromMarkdown.mutateAsync({ bookId, questionsPerChapter: pipelineQuestionsPerChapter, replaceExisting: false, quizMode: pipelineQuizMode, difficulty: pipelineDifficulty });
        }
      }
      if (pipelineQuizTypes.essay) {
        // 申論題是背景執行，不需要輪詢
        generateBookEssayQuestions.mutate({ bookId, countPerChapter: pipelineEssayCountPerChapter, difficulty: pipelineEssayDifficulty });
      }
      if (!pipelineQuizTypes.multiple) {
        // 如果只出申論題，跳過選擇題輪詢，直接完成
        const quizStepSec2 = Math.round((Date.now() - pipelineStepStartRef.current) / 1000);
        setPipelineStepTimes(prev => ({ ...prev, quiz: quizStepSec2 }));
        const totalSec2 = Math.round((Date.now() - pipelineStartRef.current) / 1000);
        setPipelineTotalTime(totalSec2);
        stopPipelineTimer();
        setPipelineStep('done');
        setPipelineRunning(false);
        utils.smartBookLearningAdmin.getChapterReviewQuizCounts.invalidate({ bookId });
        return;
      }
      // 後端已啟動背景出題，開始主動輪詢等待完成
      let quizDone = false;
      let pollCount = 0;
      while (!quizDone && !pipelineAbortRef.current && pollCount < 300) {
        await new Promise(r => setTimeout(r, 2000));
        pollCount++;
        try {
          const prog = await utils.smartBookLearningAdmin.getQuizGenFromMarkdownProgress.fetch({ bookId });
          setPipelineQuizCurrent(prog.current ?? 0);
          setPipelineQuizTotal(prog.total ?? 0);
          setPipelineQuizChapter((prog as any).currentChapterTitle ?? '');
          setPipelineQuizGenerated((prog as any).totalGenerated ?? 0);
          if (prog.status === 'done') {
            quizDone = true;
          }
        } catch { /* 單次輪詢失敗不中斷 */ }
      }
      const quizStepSec = Math.round((Date.now() - pipelineStepStartRef.current) / 1000);
      setPipelineStepTimes(prev => ({ ...prev, quiz: quizStepSec }));
      const totalSec = Math.round((Date.now() - pipelineStartRef.current) / 1000);
      setPipelineTotalTime(totalSec);
      stopPipelineTimer();
      setPipelineStep('done');
      setPipelineRunning(false);
      utils.smartBookLearningAdmin.getChapterReviewQuizCounts.invalidate({ bookId });
    } catch (e: any) {
      toast.error('出題失敗：' + e.message);
      stopPipelineTimer(); setPipelineRunning(false); setPipelineStep('idle');
    }
  }

  // ===== 一鍵建庫（逐頁解析成 MD）=====
  const [mdBuildRunning, setMdBuildRunning] = useState(false);
  const [mdBuildCurrent, setMdBuildCurrent] = useState(0);
  const [mdBuildTotal, setMdBuildTotal] = useState(0);
  const [mdBuildAbort, setMdBuildAbort] = useState(false);
  const { data: mdProgressData, refetch: refetchMdProgress } = trpc.smartBookMarkdown.getProgress.useQuery(
    { bookId },
    { refetchInterval: mdBuildRunning ? 3000 : false }
  );
  const buildPageMd = trpc.smartBookMarkdown.buildPage.useMutation();
  // MD 預覽 Dialog
  const [showMdPreview, setShowMdPreview] = useState(false);
  const [mdViewMode, setMdViewMode] = useState<'rendered' | 'raw' | 'clean'>('rendered');
  const [mdPreviewPage, setMdPreviewPage] = useState<number | null>(null);
  const { data: mdPreviewData, isLoading: mdPreviewLoading } = trpc.smartBookMarkdown.getPageMarkdown.useQuery(
    { bookId, page: mdPreviewPage ?? 0 },
    { enabled: !!mdPreviewPage && showMdPreview }
  );

  // ===== MD 清洗預覽 =====
  const [showCleanPreview, setShowCleanPreview] = useState(false);
  const [cleanPreviewLimit, setCleanPreviewLimit] = useState(20);
  const { data: cleanPreviewData, isLoading: cleanPreviewLoading, refetch: refetchCleanPreview } = trpc.examSourceAdmin.previewClean.useQuery(
    { bookId, limit: cleanPreviewLimit },
    { enabled: showCleanPreview }
  );
  const applyCleanMutation = trpc.examSourceAdmin.applyClean.useMutation({
    onSuccess: (res) => {
      toast.success(`清洗完成！共更新 ${res.updated} / ${res.total} 題`);
      setShowCleanPreview(false);
    },
    onError: (err) => toast.error(`清洗失敗：${err.message}`),
  });

  // ===== 分批建立頁面索引 =====
  const [pageIndexBuilding, setPageIndexBuilding] = useState(false);
  const [pageIndexCurrent, setPageIndexCurrent] = useState(0);
  const [pageIndexTotal, setPageIndexTotal] = useState(0);
  const [pageIndexJobId, setPageIndexJobId] = useState<string | null>(null);
  const startPageIndexJob = trpc.smartBookAdmin.startPageIndexJob.useMutation();
  const getPageIndexJobStatus = trpc.smartBookAdmin.getPageIndexJobStatus.useQuery(
    { id: bookId },
    { enabled: pageIndexBuilding, refetchInterval: pageIndexBuilding ? 3000 : false }
  );

  // 輪詢進度更新
  useEffect(() => {
    if (!pageIndexBuilding || !getPageIndexJobStatus.data) return;
    const { isDone, isFailed, message } = getPageIndexJobStatus.data;
    // 從 processingStep 解析進度（格式：「正在提取文字：第 X / Y 頁」）
    const match = message?.match(/(\d+)\s*\/\s*(\d+)/);
    if (match) {
      setPageIndexCurrent(parseInt(match[1]));
      setPageIndexTotal(parseInt(match[2]));
    }
    if (isDone) {
      setPageIndexBuilding(false);
      setPageIndexJobId(null);
      toast.success(`頁面索引建立完成！${message}`);
      // 先 refetch 確保 book.pageIndex 已更新，再換算節頁碼（避免 race condition）
      refetch().then(() => {
        recalcSectionPages.mutateAsync({ id: bookId }).then(r => {
          if (r.fixedCount > 0) toast.success(`節頁碼換算完成：${r.fixedCount} 個節已更新`);
        }).catch(() => {});
      });
    } else if (isFailed) {
      setPageIndexBuilding(false);
      setPageIndexJobId(null);
      toast.error(`建立頁面索引失敗：${message}`);
    }
  }, [getPageIndexJobStatus.data, pageIndexBuilding]);

  async function startBuildPageIndex() {
    if (!book) return;
    const totalPages = book.totalPages;
    if (!totalPages || totalPages === 0) {
      toast.error('書本尚未取得總頁數，請確認 PDF 已上傳並重新整理');
      return;
    }
    try {
      setPageIndexBuilding(true);
      setPageIndexTotal(totalPages);
      setPageIndexCurrent(0);
      const result = await startPageIndexJob.mutateAsync({ id: bookId, totalPages, chunkSize: 30 });
      setPageIndexJobId(result.jobId);
      toast.info(`已開始建立頁面索引（背景執行），共 ${totalPages} 頁，每批 30 頁。請稍候，進度將自動更新...`);
    } catch (e: any) {
      setPageIndexBuilding(false);
      toast.error('建立頁面索引失敗：' + e.message);
    }
  }

  // ===== 一鍵提取原文（直接從 extractedText 切割，不呼叫 AI）=====
  const [rawBuildRunning, setRawBuildRunning] = useState(false);
  const [rawBuildCurrent, setRawBuildCurrent] = useState(0);
  const [rawBuildTotal, setRawBuildTotal] = useState(0);
  const [rawBuildAbort, setRawBuildAbort] = useState(false);
  const { data: rawProgressData, refetch: refetchRawProgress } = trpc.smartBookMarkdown.getRawTextProgress.useQuery(
    { bookId },
    { refetchInterval: rawBuildRunning ? 2000 : false }
  );
  const buildPageRaw = trpc.smartBookMarkdown.buildPageRawText.useMutation();
  const batchExtractRawText = trpc.smartBookMarkdown.batchExtractRawText.useMutation();

  async function startRawBuild() {
    if (!book) return;
    const pageIndex = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }> | null;
    // 如果已有 pageIndex，用它的頁碼列表；否則用 totalPages 產生 1~N 的頁碼列表
    let allPages: number[];
    if (pageIndex && pageIndex.length > 0) {
      allPages = pageIndex.map((p: any) => p.page);
    } else if (book.totalPages && book.totalPages > 0) {
      allPages = Array.from({ length: book.totalPages }, (_, i) => i + 1);
      // 尚未建立頁面索引，直接提取全部頁面（不需要索引）
    } else {
      toast.error('此書本尚未取得頁數，請先確認 PDF 已上傳');
      return;
    }
    const progressResult = await utils.smartBookMarkdown.getRawTextProgress.fetch({ bookId });
    const doneSet = new Set<number>(progressResult?.donePageSet ?? []);
    const pendingPages = allPages.filter((p: number) => !doneSet.has(p));
    const alreadyDone = doneSet.size;
    setRawBuildTotal(allPages.length);
    setRawBuildCurrent(alreadyDone);
    setRawBuildRunning(true);
    setRawBuildAbort(false);
    if (alreadyDone > 0) toast.info(`從上次中斷處繼續，已完成 ${alreadyDone} 頁，剩餘 ${pendingPages.length} 頁待提取`);
    let done = alreadyDone;
    // 批次處理（每次 20 頁並行，加快速度）
    const BATCH = 20;
    for (let i = 0; i < pendingPages.length; i += BATCH) {
      if (rawBuildAbort) break;
      const batch = pendingPages.slice(i, i + BATCH);
      await Promise.all(batch.map(page => buildPageRaw.mutateAsync({ bookId, page }).catch(() => {})));
      done += batch.length;
      setRawBuildCurrent(done);
    }
    setRawBuildRunning(false);
    refetchRawProgress();
    toast.success(`原文提取完成！共處理 ${done} 頁`);
  }

  const book = data?.book;

  async function startMdBuild() {
    if (!book) return;
    const pageIndex = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }> | null;
    // 如果已有 pageIndex，用它的頁碼列表；否則用 totalPages 產生 1~N 的頁碼列表
    let allPages: number[];
    if (pageIndex && pageIndex.length > 0) {
      allPages = pageIndex.map((p: any) => p.page);
    } else if (book.totalPages && book.totalPages > 0) {
      allPages = Array.from({ length: book.totalPages }, (_, i) => i + 1);
    } else {
      toast.error('此書本尚未取得頁數，請先確認 PDF 已上傳');
      return;
    }
    // 先查詢已建完成的頁碼，支援斷點續建
    const progressResult = await utils.smartBookMarkdown.getProgress.fetch({ bookId });
    const doneSet = new Set<number>(progressResult?.donePageSet ?? []);
    const pendingPages = allPages.filter((p: number) => !doneSet.has(p));
    const alreadyDone = doneSet.size;
    setMdBuildTotal(allPages.length);
    setMdBuildCurrent(alreadyDone);
    setMdBuildRunning(true);
    setMdBuildAbort(false);
    if (alreadyDone > 0) toast.info(`從上次中斷處繼續，已完成 ${alreadyDone} 頁，剩餘 ${pendingPages.length} 頁待建`);
    let done = alreadyDone;
    for (const page of pendingPages) {
      if (mdBuildAbort) break;
      try {
        await buildPageMd.mutateAsync({ bookId, page });
      } catch { /* 單頁失敗不中斷 */ }
      done++;
      setMdBuildCurrent(done);
    }
    setMdBuildRunning(false);
    refetchMdProgress();
    toast.success(`建庫完成！共處理 ${done} 頁`);
  }

  const importChapterJsonPackage = async (
    chaptersToImport: NormalizedChapterImport[],
    pagesToImport: NormalizedPageImport[],
    preparedChapterAids: PreparedChapterAidImport[],
    replaceExisting: boolean
  ) => {
    if (pagesToImport.length <= LOCAL_IMPORT_PAGE_CHUNK_SIZE) {
      importLocalPackage.mutate({
        bookId,
        chapters: chaptersToImport,
        pages: pagesToImport,
        preparedChapterAids,
        replaceExistingChapters: replaceExisting,
        replacePageCache: true,
      });
      return;
    }

    try {
      let importedChapters = 0;
      let importedPages = 0;
      let importedPreparedAids = 0;
      if (chaptersToImport.length > 0 || preparedChapterAids.length > 0) {
        const result = await importLocalPackage.mutateAsync({
          bookId,
          chapters: chaptersToImport,
          pages: [],
          preparedChapterAids,
          replaceExistingChapters: replaceExisting,
          replacePageCache: true,
          suppressImportToast: true,
        });
        importedChapters += result.importedChapters;
        importedPages += result.importedPages;
        importedPreparedAids += result.importedPreparedAids ?? 0;
      }

      for (let index = 0; index < pagesToImport.length; index += LOCAL_IMPORT_PAGE_CHUNK_SIZE) {
        const chunk = pagesToImport.slice(index, index + LOCAL_IMPORT_PAGE_CHUNK_SIZE);
        const result = await importLocalPackage.mutateAsync({
          bookId,
          chapters: [],
          pages: chunk,
          preparedChapterAids: [],
          replaceExistingChapters: false,
          replacePageCache: index === 0,
          suppressImportToast: true,
        });
        importedPages += result.importedPages;
      }

      utils.smartBookAdmin.getById.invalidate({ id: bookId });
      utils.smartBookAdmin.list.invalidate();
      refetch();
      setShowChapterImportDialog(false);
      toast.success(`匯入完成：${importedChapters} 個章節/小節、${importedPages} 頁原文、${importedPreparedAids} 章預生成內容`);
    } catch (error) {
      console.error(error);
    }
  };

  const effectivePageOffset = book?.pageOffset || 0;
  // currentPage 是 PDF 頁碼，初始値應從書本第 1 頁開始（= 1 + pageOffset）
  const [currentPage, setCurrentPage] = useState(() => 1 + (book?.pageOffset || 0));
  // 懶加載：預設不顯示 PDF，點擊按鈕才載入
  const [pdfVisible, setPdfVisible] = useState(false);
  // 當 pageOffset 更新時，同步跳到書本第 1 頁
  useEffect(() => {
    setCurrentPage(1 + effectivePageOffset);
  }, [effectivePageOffset]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
      </div>
    );
  }

  if (!book) return null;

  return (
    <>
    <div className="flex flex-col fixed inset-0 z-50 bg-white">
      <ChapterJsonImportDialog
        open={showChapterImportDialog}
        isPending={importLocalPackage.isPending}
        onClose={() => setShowChapterImportDialog(false)}
        onImport={importChapterJsonPackage}
      />
      {/* 頂部標題列 */}
      <div className="flex items-center gap-3 p-3 bg-white border-b">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ChevronLeft className="w-4 h-4 mr-1" />
          返回
        </Button>
        <div className="flex-1 min-w-0">
          <h2 className="font-semibold text-sm truncate">{book.title}</h2>
          <p className="text-xs text-gray-500">
            {book.author ? <span className="mr-1 text-blue-600 font-medium">✍ {book.author} 老師</span> : <span className="mr-1 text-red-500">⚠ 作者未填</span>} ·
            {book.totalPages} 頁 ·
            <span className={`ml-1 ${
              book.processingStatus === "ready" ? "text-green-600" :
              book.processingStatus === "processing" ? "text-blue-600" :
              book.processingStatus === "failed" ? "text-red-600" : "text-gray-500"
            }`}>
              {book.processingStatus === "ready" ? "✓ 處理完成" :
               book.processingStatus === "processing" ? "⟳ 處理中..." :
               book.processingStatus === "failed" ? "✗ 處理失敗" : "等待處理"}
            </span>
            {book.processingStep && (
              <span className="ml-1 text-gray-400">— {book.processingStep}</span>
            )}
          </p>
        </div>
        {/* ① 建立頁面索引（已隱藏，tocCode 換算不需要索引）*/}
        {false && (
        <Button
          variant="outline"
          size="sm"
          className="text-orange-600 border-orange-200 hover:bg-orange-50 hover:text-orange-700"
          onClick={startBuildPageIndex}
          disabled={pageIndexBuilding}
          title="分批提取 PDF 文字並建立頁面索引（每批 50 頁，避免超時），不清除章節。建立後自動換算節頁碼"
        >
          {pageIndexBuilding ? (
            <><Loader2 className="w-4 h-4 mr-1 animate-spin" />建立索引中 {pageIndexCurrent}/{pageIndexTotal}...</>
          ) : (
            <><span className="mr-1 font-bold text-orange-500">①</span><RefreshCw className="w-4 h-4 mr-1" />{book.pageIndex && (book.pageIndex as any[]).length > 0 ? '重建頁面索引' : '建立頁面索引'}</>
          )}
        </Button>
        )}
        {/* ⚡ 一鍵全書流程（提取→建庫→出題） */}
        <Button
          variant="outline"
          size="sm"
          className="text-sky-700 border-sky-300 bg-sky-50 hover:bg-sky-100 hover:text-sky-800 font-semibold"
          onClick={() => setShowChapterImportDialog(true)}
          disabled={importLocalPackage.isPending}
          title="匯入本地端產生的 smart_book_package.json，包含章節、頁碼、TXT、MD 與預生成重點"
        >
          {importLocalPackage.isPending ? (
            <><Loader2 className="w-4 h-4 mr-1 animate-spin" />匯入中...</>
          ) : (
            <><FileJson className="w-4 h-4 mr-1" />匯入 JSON</>
          )}
        </Button>
        {false && (
        <Button
          variant="outline"
          size="sm"
          className="text-purple-700 border-purple-300 bg-purple-50 hover:bg-purple-100 hover:text-purple-800 font-semibold"
          onClick={() => { setShowPipelineDialog(true); }}
          disabled={pipelineRunning}
          title="自動依序執行：提取原文 → 建庫 Markdown → AI 出題，全程自動完成"
        >
          {pipelineRunning ? (
            <><Loader2 className="w-4 h-4 mr-1 animate-spin" />流程執行中...</>
          ) : (
            <><Zap className="w-4 h-4 mr-1" />⚡ 一鍵全書流程</>
          )}
        </Button>
        )}
        {/* ② 一鍵提取原文 */}
        {false && (
        <Button
          variant="outline"
          size="sm"
          className="text-blue-600 border-blue-200 hover:bg-blue-50 hover:text-blue-700"
          onClick={() => {
            if (rawBuildRunning) {
              setRawBuildAbort(true);
              toast.warning('正在終止原文提取...');
            } else {
              startRawBuild();
            }
          }}
          title={`直接從 PDF 提取每頁原始文字存入資料庫，不呼叫 AI，速度極快。已完成：${rawProgressData?.donePages ?? 0}/${rawProgressData?.totalPages ?? 0} 頁`}
        >
          {rawBuildRunning ? (
            <><Loader2 className="w-4 h-4 mr-1 animate-spin" />提取中 {rawBuildCurrent}/{rawBuildTotal}... (點擊停止)</>
          ) : (
            <><span className="mr-1 font-bold text-blue-500">②</span><FileText className="w-4 h-4 mr-1" />一鍵提取原文 {rawProgressData?.totalPages ? `(${rawProgressData.donePages ?? 0}/${rawProgressData.totalPages})` : ''}</>
          )}
        </Button>
        )}
        {/* ③ 一鍵建庫 */}
        {false && (
        <Button
          variant="outline"
          size="sm"
          className="text-teal-600 border-teal-200 hover:bg-teal-50 hover:text-teal-700"
          onClick={() => {
            if (mdBuildRunning) {
              setMdBuildAbort(true);
              toast.warning('正在終止建庫...');
            } else {
              startMdBuild();
            }
          }}
          title={`逐頁解析全書內容成結構化 Markdown 存入資料庫，智能問答將優先讀取 MD 避免幻覺。已完成：${mdProgressData?.donePages ?? 0}/${mdProgressData?.totalPages ?? 0} 頁`}
        >
          {mdBuildRunning ? (
            <><Loader2 className="w-4 h-4 mr-1 animate-spin" />建庫中 {mdBuildCurrent}/{mdBuildTotal}... (點擊停止)</>
          ) : (
            <><span className="mr-1 font-bold text-teal-500">③</span><FileText className="w-4 h-4 mr-1" />一鍵建庫 {mdProgressData?.totalPages ? `(${mdProgressData.donePages ?? 0}/${mdProgressData.totalPages})` : ''}</>
          )}
        </Button>
        )}
        {/* 一鍵清除章號前綴（已隱藏）*/}
        {false && (
        <Button
          variant="outline"
          size="sm"
          className="text-rose-600 border-rose-200 hover:bg-rose-50 hover:text-rose-700"
          onClick={() => fixSectionTitlePrefixes.mutate({ bookId })}
          disabled={fixSectionTitlePrefixes.isPending}
          title="自動溃描所有節名稱，移除多餘的章號前綴（如「第一章 第一節 XXX」→「第一節 XXX」）"
        >
          {fixSectionTitlePrefixes.isPending ? (
            <><Loader2 className="w-4 h-4 mr-1 animate-spin" />清除中...</>
          ) : (
            <><Eraser className="w-4 h-4 mr-1" />清除章號前綴</>
          )}
        </Button>
        )}
        {/* ④ 換算節頁碼 */}
        {book.pdfUrl && (
          <Button variant="outline" size="sm" className="text-violet-600 border-violet-200 hover:bg-violet-50 hover:text-violet-700"
            onClick={() => {
              setRecalcContentStartPage('');
              setShowRecalcDialog(true);
            }}
            disabled={recalcSectionPages.isPending}
            title="使用已建立的頁面索引，搜尋節名稱自動換算頁碼，不重新提取 PDF。修改節名稱後可單獨執行此步驟">
            {recalcSectionPages.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />換算中...</> : <><RefreshCw className="w-4 h-4 mr-1" /><span className="mr-1 font-bold text-violet-500">⑤</span>換算節頁碼</>}
          </Button>
        )}
        {/* 以下按鈕暫時隱藏 */}
        {false && (
          <>
        {/* 查看 MD 內容按鈕（隱藏） */}
        {(mdProgressData?.donePages ?? 0) > 0 && (
          <Button variant="outline" size="sm" className="text-teal-700 border-teal-300 hover:bg-teal-50"
            onClick={() => { const firstDone = mdProgressData?.donePageSet?.[0]; setMdPreviewPage(firstDone ?? null); setShowMdPreview(true); }}
            title="查看已建庫的 Markdown 內容"><Eye className="w-4 h-4 mr-1" />查看 MD</Button>
        )}
        {/* 舊版重新換算節頁碼（隱藏，已移至上方獨立按鈕）*/}
        {false && (
          <Button variant="outline" size="sm" className="text-teal-600 border-teal-200 hover:bg-teal-50 hover:text-teal-700"
            onClick={() => recalcSectionPages.mutate({ id: bookId })} disabled={recalcSectionPages.isPending}
            title="使用已建立的頁面索引，搜尋節名稱自動換算頁碼，不重新提取 PDF">
            {recalcSectionPages.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />換算中...</> : <><RefreshCw className="w-4 h-4 mr-1" />重新換算節頁碼</>}
          </Button>
        )}
        {/* 一鍵拆分長章節（隱藏） */}
        <Button variant="outline" size="sm" className="text-purple-600 border-purple-200 hover:bg-purple-50 hover:text-purple-700"
          onClick={() => batchSplit.mutate({ bookId })} disabled={batchSplit.isPending} title="自動對所有超過 8 頁的章節進行 AI 拆分">
          {batchSplit.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />拆分中...</> : <><Sparkles className="w-4 h-4 mr-1" />一鍵拆分長章節</>}
        </Button>
        {/* 重新拆分所有章節（隱藏） */}
        <Button variant="outline" size="sm" className="text-indigo-600 border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
          onClick={() => batchReSplit.mutate({ bookId })} disabled={batchReSplit.isPending} title="重新拆分所有已拆分的章節">
          {batchReSplit.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />重新拆分中...</> : <><RefreshCw className="w-4 h-4 mr-1" />重新拆分所有章節</>}
        </Button>
        {/* 一鍵生成 Q&A（隱藏） */}
        <Button variant="outline" size="sm" className="text-amber-600 border-amber-200 hover:bg-amber-50 hover:text-amber-700"
          onClick={() => setShowBatchQADialog(true)} disabled={batchGenerateQA.isPending} title="批次對所有子主題生成 Q&A">
          {batchGenerateQA.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />{progressData ? `生成中 ${progressData.current}/${progressData.total}` : "生成中..."}</> : <><MessageSquare className="w-4 h-4 mr-1" />一鍵生成 Q&A</>}
        </Button>
        {/* QA 管理（隱藏） */}
        <Button variant="outline" size="sm" className="text-purple-600 border-purple-200 hover:bg-purple-50 hover:text-purple-700"
          onClick={() => navigate(`/admin/smart-books/${bookId}/qa`)} title="查看和管理全書 Q&A 問答集">
          <BookOpen className="w-4 h-4 mr-1" />QA 管理
        </Button>
        {/* 重新處理（隱藏） */}
        <Button variant="outline" size="sm" onClick={() => reprocess.mutate({ id: bookId })} disabled={reprocess.isPending || book.processingStatus === "processing"}>
          <RefreshCw className={`w-4 h-4 mr-1 ${reprocess.isPending ? "animate-spin" : ""}`} />重新處理
        </Button>
        {/* 拆頁（已移至隱藏區塊外） */}
          </>
        )}
        {/* 📄 拆頁優化 */}
        {book.pdfUrl ? (
          <Button variant="outline" size="sm" className="text-blue-600 border-blue-200 hover:bg-blue-50"
            onClick={() => splitBookPagesMutation.mutate({ bookId })} disabled={splitBookPagesMutation.isPending || !!splitJobId} title="將書本 PDF 拆成單頁儲存，提升學生開啟速度">
            {splitJobId ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />拆頁中 {splitProgress?.currentPage ?? 0}/{splitProgress?.totalPages ?? 0}</> : <><FileText className="w-4 h-4 mr-1" />📄 拆頁優化{bookPagesSummary?.splitPageCount ? `（已完成 ${bookPagesSummary.splitPageCount} 頁）` : ''}</>}
          </Button>
        ) : null}
        {/* 拆頁進度浮窗 */}
        {splitJobId && splitProgress?.status === 'running' && (
          <div className="fixed bottom-4 right-4 bg-blue-600 text-white px-4 py-3 rounded-lg shadow-lg z-50 flex items-center gap-3">
            <Loader2 className="w-5 h-5 animate-spin" />
            <div>
              <div className="font-medium text-sm">書本拆頁中...</div>
              <div className="text-xs opacity-80">{splitProgress.message}</div>
              <div className="w-48 bg-blue-400 rounded-full h-1.5 mt-1">
                <div className="bg-white rounded-full h-1.5 transition-all"
                  style={{ width: splitProgress.totalPages > 0 ? `${(splitProgress.currentPage / splitProgress.totalPages) * 100}%` : '10%' }} />
              </div>
            </div>
          </div>
        )}
        {/* 📚 題庫管理 */}
        <Button variant="outline" size="sm" className="text-emerald-700 border-emerald-300 bg-emerald-50 hover:bg-emerald-100 hover:text-emerald-800 font-semibold"
          onClick={() => setShowQuestionBankDialog(true)}
          title="管理本書的選擇題題庫，上傳 JSON 或刪除題目">
          <BookOpenCheck className="w-4 h-4 mr-1" />📚 題庫管理
        </Button>
        {/* 刪除原始 PDF */}
        {false && book.pdfUrl && (bookPagesSummary?.splitPageCount ?? 0) > 0 ? (
          <Button variant="outline" size="sm" className="text-red-600 border-red-200 hover:bg-red-50" onClick={() => setShowDeletePdfConfirm(true)}
            title="拆頁完成後可刪除原始完整 PDF，提升資料安全"
          >
            <Trash2 className="w-4 h-4 mr-1" />刪除原始 PDF
          </Button>
        ) : null}
        {/* 刪除原始 PDF 確認對話框 */}
        {showDeletePdfConfirm && (
          <Dialog open onOpenChange={() => setShowDeletePdfConfirm(false)}>
            <DialogContent className="max-w-sm">
              <DialogHeader><DialogTitle className="text-red-600">確認刪除原始 PDF</DialogTitle></DialogHeader>
              <div className="py-3 space-y-2">
                <p className="text-sm">確定要刪除「{book.title}」的原始 PDF 檔案嗎？</p>
                <p className="text-xs text-gray-500">刪除後系統將改用已拆存的 {bookPagesSummary?.splitPageCount} 頁單頁版本提供閱讀。此操作不可復原。</p>
              </div>
              <div className="flex gap-2 justify-end">
                <Button variant="outline" size="sm" onClick={() => setShowDeletePdfConfirm(false)}>取消</Button>
                <Button variant="destructive" size="sm" onClick={() => deleteOriginalPdfMutation.mutate({ bookId })} disabled={deleteOriginalPdfMutation.isPending}>
                  {deleteOriginalPdfMutation.isPending ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : null}確定刪除
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        )}
        {/* 📄 上傳 MD 全文 */}
        {false && (
        <Button
          variant="outline"
          size="sm"
          className="text-purple-700 border-purple-300 bg-purple-50 hover:bg-purple-100 hover:text-purple-800 font-semibold"
          onClick={() => setShowUploadMdDialog(true)}
          title="上傳新的 MD 全文取代舊的 extractedText，自動重建頁面索引並清除舊快取"
        >
          <FileText className="w-4 h-4 mr-1" />📄 上傳 MD
        </Button>
        )}
        {/* 🧠 重新生成知識點 */}
        {false && (
        <Button
          variant="outline"
          size="sm"
          className="text-amber-700 border-amber-300 bg-amber-50 hover:bg-amber-100 hover:text-amber-800 font-semibold"
          onClick={() => setShowRegenLessonDialog(true)}
          disabled={batchRegenLessonPoints.isPending}
          title="清除舊知識點，重新用改良後的 prompt 生成概念理解型知識點"
        >
          {batchRegenLessonPoints.isPending ? (
            <><Loader2 className="w-4 h-4 mr-1 animate-spin" />生成中...</>
          ) : (
            <><Sparkles className="w-4 h-4 mr-1" />🧠 重新生成知識點</>
          )}
        </Button>
        )}
        {/* 📄 上傳 MD 全文 Dialog */}
        {showUploadMdDialog && (
          <Dialog open onOpenChange={(open) => { if (!open && !uploadMdLoading) setShowUploadMdDialog(false); }}>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <FileText className="w-5 h-5 text-purple-600" />
                  上傳 MD 全文
                </DialogTitle>
                <DialogDescription>
                  上傳新的 MD 檔案取代書本的全文內容（extractedText），系統會自動解析 <code># Page N</code> 標記重建頁面索引，並清除舊的快取。
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 py-2">
                {/* 檔案選擇 */}
                <div>
                  <Label className="text-sm font-medium mb-1.5 block">選擇檔案（ZIP 或多個 MD/TXT）</Label>
                  <input
                    type="file"
                    accept=".zip,.md,.txt"
                    multiple
                    className="block w-full text-sm text-gray-600 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-sm file:font-medium file:bg-purple-50 file:text-purple-700 hover:file:bg-purple-100 cursor-pointer border border-gray-200 rounded-md p-1"
                    onChange={(e) => handleMdFilesChange(e.target.files)}
                  />
                  {uploadMdFiles.length > 0 && (
                    <div className="mt-1.5 text-xs text-gray-500">
                      {uploadMdFiles.length === 1
                        ? `已選擇：${uploadMdFiles[0].name}`
                        : `已選 ${uploadMdFiles.length} 個 MD 檔案，上傳時會自動打包成 ZIP`
                      }
                    </div>
                  )}
                </div>
                {/* 預覽 */}
                {uploadMdPreview && (
                  <div>
                    <Label className="text-sm font-medium mb-1.5 block">預覽</Label>
                    <pre className="bg-gray-50 border border-gray-200 rounded-md p-3 text-xs text-gray-700 max-h-48 overflow-y-auto whitespace-pre-wrap font-mono">{uploadMdPreview}</pre>
                  </div>
                )}
                {/* 說明 */}
                <div className="bg-blue-50 border border-blue-200 rounded-md p-3 text-xs text-blue-700 space-y-1">
                  <div className="font-semibold">📌 上傳方式</div>
                  <div>• <strong>推薦：</strong>將所有 page_xxxx.md 檔案打包成 <strong>ZIP</strong> 再上傳（支援幾百頁）</div>
                  <div>• 也可以直接選擇多個 MD 檔，系統會自動打包</div>
                  <div>• 檔名格式：<code className="bg-blue-100 px-1 rounded">page_0001.md</code>，系統依檔名數字自動對應頁碼</div>
                  <div>• 上傳後舊快取自動清除，下次擷取會從新 MD 讀取</div>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => { setShowUploadMdDialog(false); setUploadMdFiles([]); setUploadMdPreview(''); }} disabled={uploadMdLoading}>取消</Button>
                <Button
                  className="bg-purple-600 hover:bg-purple-700 text-white"
                  onClick={handleUploadMdSubmit}
                  disabled={uploadMdFiles.length === 0 || uploadMdLoading}
                >
                  {uploadMdLoading ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />上傳中...</> : <><Upload className="w-4 h-4 mr-1" />確認上傳</>}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
        {/* ⑤ 備課設計 */}
        {false && (
        <a
          href={`/admin/smart-book-unit-qa/${bookId}?from=bookEditor`}
          className="inline-flex items-center gap-1 px-3 py-1.5 text-sm border border-green-200 text-green-700 rounded-md hover:bg-green-50 transition-colors font-medium"
        >
          <span className="mr-1 font-bold text-green-500">④</span><BookOpenCheck className="w-4 h-4" />備課設計
        </a>
        )}
      </div>
      {/* 🧠 重新生成知識點 Dialog */}
      {showRegenLessonDialog && (
        <Dialog open onOpenChange={(open) => { if (!open && !batchRegenLessonPoints.isPending) setShowRegenLessonDialog(false); }}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-600" />
                重新生成全書知識點
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="bg-amber-50 border border-amber-200 rounded-md p-3 text-sm text-amber-800">
                ⚠️ 此操作會清除全書所有舊知識點，重新用「概念理解型」 prompt 生成，不再出計算題。
              </div>
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="regenAutoCount"
                    checked={regenLessonAutoCount}
                    onChange={(e) => setRegenLessonAutoCount(e.target.checked)}
                    className="rounded"
                  />
                  <label htmlFor="regenAutoCount" className="text-sm">自動依頁數決定題數（每頁約 2~3 題）</label>
                </div>
                {!regenLessonAutoCount && (
                  <div className="flex items-center gap-2">
                    <label className="text-sm w-28">每章生成題數：</label>
                    <input
                      type="number"
                      min={3}
                      max={20}
                      value={regenLessonCount}
                      onChange={(e) => setRegenLessonCount(Number(e.target.value))}
                      className="w-20 border rounded px-2 py-1 text-sm"
                    />
                    <span className="text-sm text-gray-500">題（建議 5~10）</span>
                  </div>
                )}
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setShowRegenLessonDialog(false)} disabled={batchRegenLessonPoints.isPending}>取消</Button>
              <Button
                size="sm"
                className="bg-amber-600 hover:bg-amber-700 text-white"
                disabled={batchRegenLessonPoints.isPending}
                onClick={() => batchRegenLessonPoints.mutate({
                  bookId,
                  count: regenLessonCount,
                  autoCount: regenLessonAutoCount,
                  replaceExisting: true,
                  skipExisting: false,
                })}
              >
                {batchRegenLessonPoints.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />生成中...</> : '確認重新生成'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {/* 一鍵全書流程 Dialog */}
      {showPipelineDialog && (
        <Dialog open onOpenChange={(open) => {
          if (!open && !pipelineRunning) setShowPipelineDialog(false);
        }}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Zap className="w-5 h-5 text-purple-600" />
                一鍵全書流程
                {pipelineRunning && (
                  <span className="ml-auto text-sm font-normal text-gray-500">總計時：{formatSec(pipelineElapsed)}</span>
                )}
                {pipelineStep === 'done' && pipelineTotalTime !== null && (
                  <span className="ml-auto text-sm font-normal text-green-600">總耗時：{formatSec(pipelineTotalTime)}</span>
                )}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              {pipelineStep === 'idle' && !pipelineRunning && pipelineStep !== 'done' ? (
                <div className="space-y-3">
                  <p className="text-sm text-gray-600">
                    自動依序執行以下三個步驟，全程不需手動介入：
                  </p>
                  <div className="space-y-2">
                    <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-lg">
                      <span className="w-7 h-7 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-sm font-bold flex-shrink-0">1</span>
                      <div>
                        <p className="text-sm font-medium text-blue-800">提取原文</p>
                        <p className="text-xs text-blue-600">從 PDF 提取每頁原始文字（已完成頁面自動跳過）</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 p-3 bg-teal-50 rounded-lg">
                      <span className="w-7 h-7 rounded-full bg-teal-100 text-teal-700 flex items-center justify-center text-sm font-bold flex-shrink-0">2</span>
                      <div>
                        <p className="text-sm font-medium text-teal-800">建庫 Markdown</p>
                        <p className="text-xs text-teal-600">AI 將原文整理成結構化 Markdown（已建庫頁面自動跳過）</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 p-3 bg-amber-50 rounded-lg">
                      <span className="w-7 h-7 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-sm font-bold flex-shrink-0">3</span>
                      <div>
                        <p className="text-sm font-medium text-amber-800">AI 出題</p>
                        <p className="text-xs text-amber-600">依據 Markdown 內容對每個章節自動出題（不依賴知識點）</p>
                      </div>
                    </div>
                  </div>
                  {/* 出題設定 */}
                  <div className="border border-amber-200 bg-amber-50 rounded-lg p-3 space-y-3">
                    <p className="text-xs font-semibold text-amber-800">步驟 3 「AI 出題」設定</p>

                    {/* 出題類型勾選 */}
                    <div>
                      <label className="text-xs text-gray-600 block mb-1.5">出題類型（可多選）</label>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => { const n = { ...pipelineQuizTypes, multiple: !pipelineQuizTypes.multiple }; setPipelineQuizTypes(n); localStorage.setItem('pipelineQuizTypes', JSON.stringify(n)); }}
                          className={`flex-1 flex items-center gap-1.5 px-3 py-2 rounded-lg border-2 text-xs font-medium transition-all ${
                            pipelineQuizTypes.multiple ? 'bg-green-50 border-green-500 text-green-700' : 'bg-gray-50 border-gray-200 text-gray-400'
                          }`}
                        >
                          <div className={`w-3.5 h-3.5 rounded border-2 flex items-center justify-center flex-shrink-0 ${
                            pipelineQuizTypes.multiple ? 'bg-green-500 border-green-500' : 'border-gray-300'
                          }`}>{pipelineQuizTypes.multiple && <span className="text-white text-[9px] font-bold">✓</span>}</div>
                          <BookOpenCheck className="w-3.5 h-3.5" />選擇題
                        </button>
                        <button
                          type="button"
                          onClick={() => { const n = { ...pipelineQuizTypes, essay: !pipelineQuizTypes.essay }; setPipelineQuizTypes(n); localStorage.setItem('pipelineQuizTypes', JSON.stringify(n)); }}
                          className={`flex-1 flex items-center gap-1.5 px-3 py-2 rounded-lg border-2 text-xs font-medium transition-all ${
                            pipelineQuizTypes.essay ? 'bg-blue-50 border-blue-500 text-blue-700' : 'bg-gray-50 border-gray-200 text-gray-400'
                          }`}
                        >
                          <div className={`w-3.5 h-3.5 rounded border-2 flex items-center justify-center flex-shrink-0 ${
                            pipelineQuizTypes.essay ? 'bg-blue-500 border-blue-500' : 'border-gray-300'
                          }`}>{pipelineQuizTypes.essay && <span className="text-white text-[9px] font-bold">✓</span>}</div>
                          <FileText className="w-3.5 h-3.5" />申論題
                        </button>
                      </div>
                      {!pipelineQuizTypes.multiple && !pipelineQuizTypes.essay && (
                        <p className="text-xs text-red-500 mt-1">請至少勾選一種題型</p>
                      )}
                    </div>

                    {/* 選擇題設定 */}
                    {pipelineQuizTypes.multiple && (
                      <div className="space-y-2 pt-1 border-t border-amber-200">
                        <p className="text-xs text-green-700 font-medium pt-1">選擇題設定</p>
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="text-xs text-gray-600 block mb-1">出題模式</label>
                            <select
                              className="w-full text-xs border border-gray-300 rounded px-2 py-1 bg-white"
                              value={pipelineQuizMode}
                              onChange={e => setPipelineQuizMode(e.target.value as 'option_swap' | 'variation' | 'both')}
                            >
                              <option value="variation">變化題</option>
                              <option value="option_swap">換選項</option>
                              <option value="both">兩者都出</option>
                            </select>
                          </div>
                          <div>
                            <label className="text-xs text-gray-600 block mb-1">難易度</label>
                            <select
                              className="w-full text-xs border border-gray-300 rounded px-2 py-1 bg-white"
                              value={pipelineDifficulty}
                              onChange={e => setPipelineDifficulty(e.target.value as 'easy' | 'medium' | 'hard' | 'mixed')}
                            >
                              <option value="easy">簡單</option>
                              <option value="medium">中等</option>
                              <option value="hard">困難</option>
                              <option value="mixed">混合</option>
                            </select>
                          </div>
                          <div>
                            <label className="text-xs text-gray-600 block mb-1">每章題數</label>
                            <select
                              className="w-full text-xs border border-gray-300 rounded px-2 py-1 bg-white"
                              value={pipelineQuestionsPerChapter}
                              onChange={e => setPipelineQuestionsPerChapter(Number(e.target.value))}
                            >
                              {[3, 5, 8, 10, 15, 20].map(n => (
                                <option key={n} value={n}>{n} 題</option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <p className="text-xs text-amber-600">
                          {pipelineQuizMode === 'variation' ? '變化題：改變題目中的數字或情境，出相似但不同的新題目' : pipelineQuizMode === 'option_swap' ? '換選項：保留原題題帹，重新設計 ABCD 選項' : '兩者都出：同時生成變化題和換選項，題數各一半'}
                        </p>
                      </div>
                    )}

                    {/* 申論題設定 */}
                    {pipelineQuizTypes.essay && (
                      <div className="space-y-2 pt-1 border-t border-amber-200">
                        <p className="text-xs text-blue-700 font-medium pt-1">申論題設定</p>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-xs text-gray-600 block mb-1">每章題數</label>
                            <select
                              className="w-full text-xs border border-gray-300 rounded px-2 py-1 bg-white"
                              value={pipelineEssayCountPerChapter}
                              onChange={e => { const n = Number(e.target.value); setPipelineEssayCountPerChapter(n); localStorage.setItem('pipelineEssayCountPerChapter', String(n)); }}
                            >
                              {[2, 3, 5, 8, 10].map(n => (
                                <option key={n} value={n}>{n} 題</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="text-xs text-gray-600 block mb-1">難易度</label>
                            <select
                              className="w-full text-xs border border-gray-300 rounded px-2 py-1 bg-white"
                              value={pipelineEssayDifficulty}
                              onChange={e => { setPipelineEssayDifficulty(e.target.value as any); localStorage.setItem('pipelineEssayDifficulty', e.target.value); }}
                            >
                              <option value="easy">簡單</option>
                              <option value="medium">中等</option>
                              <option value="hard">困難</option>
                              <option value="mixed">混合</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <Button variant="outline" size="sm" onClick={() => setShowPipelineDialog(false)}>取消</Button>
                    <Button size="sm" className="bg-purple-600 hover:bg-purple-700 text-white" disabled={!pipelineQuizTypes.multiple && !pipelineQuizTypes.essay} onClick={() => startFullPipeline()}>
                      <Zap className="w-4 h-4 mr-1" />開始執行
                    </Button>
                  </div>
                </div>
              ) : pipelineStep === 'done' ? (
                /* 完成畫面 */
                <div className="space-y-4">
                  <div className="text-center py-3">
                    <div className="w-14 h-14 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-3">
                      <CheckCircle className="w-8 h-8 text-green-600" />
                    </div>
                    <p className="text-lg font-bold text-green-700">全書流程完成！</p>
                    {pipelineTotalTime !== null && (
                      <p className="text-sm text-gray-500 mt-1">總耗時：<span className="font-semibold text-gray-700">{formatSec(pipelineTotalTime)}</span></p>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="bg-blue-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-blue-600 font-medium mb-1">提取原文</p>
                      <p className="text-lg font-bold text-blue-700">{pipelineStepTimes.raw !== null ? formatSec(pipelineStepTimes.raw) : '-'}</p>
                    </div>
                    <div className="bg-teal-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-teal-600 font-medium mb-1">建庫 Markdown</p>
                      <p className="text-lg font-bold text-teal-700">{pipelineStepTimes.md !== null ? formatSec(pipelineStepTimes.md) : '-'}</p>
                    </div>
                    <div className="bg-amber-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-amber-600 font-medium mb-1">AI 出題</p>
                      <p className="text-lg font-bold text-amber-700">{pipelineStepTimes.quiz !== null ? formatSec(pipelineStepTimes.quiz) : '-'}</p>
                    </div>
                  </div>
                  <p className="text-xs text-gray-500 text-center">
                    {pipelineQuizTypes.multiple && `選擇題共生成 ${pipelineQuizGenerated} 題`}
                    {pipelineQuizTypes.multiple && pipelineQuizTypes.essay && ' · '}
                    {pipelineQuizTypes.essay && '申論題背景生成中'}
                  </p>
                  <div className="flex justify-end">
                    <Button size="sm" onClick={() => { setShowPipelineDialog(false); setPipelineStep('idle'); }}>關閉</Button>
                  </div>
                </div>
              ) : (
                /* 執行中畫面 */
                <div className="space-y-4">
                  {/* 步驟1：提取原文 */}
                  <div className={`p-3 rounded-lg border transition-all ${
                    pipelineStep === 'raw' ? 'border-blue-300 bg-blue-50' :
                    pipelineStepTimes.raw !== null ? 'border-green-200 bg-green-50' : 'border-gray-200 bg-gray-50'
                  }`}>
                    <div className="flex items-center gap-2">
                      {pipelineStepTimes.raw !== null ? (
                        <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0" />
                      ) : pipelineStep === 'raw' ? (
                        <Loader2 className="w-5 h-5 text-blue-600 animate-spin flex-shrink-0" />
                      ) : (
                        <span className="w-5 h-5 rounded-full border-2 border-gray-300 flex-shrink-0" />
                      )}
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-medium">步驟 1：提取原文</p>
                          {pipelineStep === 'raw' && <span className="text-xs text-blue-600">{formatSec(pipelineStepElapsed)}</span>}
                          {pipelineStepTimes.raw !== null && <span className="text-xs text-green-600">{formatSec(pipelineStepTimes.raw)}</span>}
                        </div>
                        {pipelineStep === 'raw' && (
                          <>
                            <div className="w-full bg-gray-200 rounded-full h-1.5 mt-1.5">
                              <div className="h-full bg-blue-500 rounded-full transition-all" style={{ width: pipelineRawCurrent < 0 ? '5%' : pipelineRawTotal > 0 ? `${Math.round((pipelineRawCurrent / pipelineRawTotal) * 100)}%` : '0%' }} />
                            </div>
                            <p className="text-xs text-blue-600 mt-1">
                              {pipelineRawCurrent < 0 ? '解析 PDF 中...' : `${pipelineRawCurrent}/${pipelineRawTotal} 頁`}
                            </p>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  {/* 步驟2：建庫 */}
                  <div className={`p-3 rounded-lg border transition-all ${
                    pipelineStep === 'md' ? 'border-teal-300 bg-teal-50' :
                    pipelineStepTimes.md !== null ? 'border-green-200 bg-green-50' : 'border-gray-200 bg-gray-50'
                  }`}>
                    <div className="flex items-center gap-2">
                      {pipelineStepTimes.md !== null ? (
                        <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0" />
                      ) : pipelineStep === 'md' ? (
                        <Loader2 className="w-5 h-5 text-teal-600 animate-spin flex-shrink-0" />
                      ) : (
                        <span className="w-5 h-5 rounded-full border-2 border-gray-300 flex-shrink-0" />
                      )}
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-medium">步驟 2：建庫 Markdown</p>
                          {pipelineStep === 'md' && <span className="text-xs text-teal-600">{formatSec(pipelineStepElapsed)}</span>}
                          {pipelineStepTimes.md !== null && <span className="text-xs text-green-600">{formatSec(pipelineStepTimes.md)}</span>}
                        </div>
                        {pipelineStep === 'md' && (
                          <>
                            <div className="w-full bg-gray-200 rounded-full h-1.5 mt-1.5">
                              <div className="h-full bg-teal-500 rounded-full transition-all" style={{ width: pipelineMdTotal > 0 ? `${Math.round((pipelineMdCurrent / pipelineMdTotal) * 100)}%` : '0%' }} />
                            </div>
                            <p className="text-xs text-teal-600 mt-1">{pipelineMdCurrent}/{pipelineMdTotal} 頁</p>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  {/* 步驟3：出題 */}
                  <div className={`p-3 rounded-lg border transition-all ${
                    pipelineStep === 'quiz' ? 'border-amber-300 bg-amber-50' :
                    pipelineStepTimes.quiz !== null ? 'border-green-200 bg-green-50' : 'border-gray-200 bg-gray-50'
                  }`}>
                    <div className="flex items-center gap-2">
                      {pipelineStepTimes.quiz !== null ? (
                        <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0" />
                      ) : pipelineStep === 'quiz' ? (
                        <Loader2 className="w-5 h-5 text-amber-600 animate-spin flex-shrink-0" />
                      ) : (
                        <span className="w-5 h-5 rounded-full border-2 border-gray-300 flex-shrink-0" />
                      )}
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-medium">步驟 3：AI 出題</p>
                          {pipelineStep === 'quiz' && <span className="text-xs text-amber-600">{formatSec(pipelineStepElapsed)}</span>}
                          {pipelineStepTimes.quiz !== null && <span className="text-xs text-green-600">{formatSec(pipelineStepTimes.quiz)}</span>}
                        </div>
                        {pipelineStep === 'quiz' && (
                          <>
                            <div className="w-full bg-gray-200 rounded-full h-1.5 mt-1.5">
                              <div className="h-full bg-amber-500 rounded-full transition-all" style={{ width: pipelineQuizTotal > 0 ? `${Math.round((pipelineQuizCurrent / pipelineQuizTotal) * 100)}%` : '5%' }} />
                            </div>
                            <p className="text-xs text-amber-600 mt-1">
                              {pipelineQuizTotal > 0 ? `${pipelineQuizCurrent}/${pipelineQuizTotal} 章節` : '準備中...'}
                              {pipelineQuizChapter && <span className="ml-1 text-gray-500 truncate">— {pipelineQuizChapter}</span>}
                            </p>
                            {pipelineQuizGenerated > 0 && <p className="text-xs text-amber-700">已生成 {pipelineQuizGenerated} 題</p>}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  {/* 總計時 */}
                  <div className="flex items-center justify-between text-xs text-gray-500 pt-1">
                    <span>總計時：<span className="font-semibold text-gray-700">{formatSec(pipelineElapsed)}</span></span>
                    <button
                      className="text-red-500 hover:text-red-700 underline text-xs"
                      onClick={() => {
                        pipelineAbortRef.current = true;
                        setPipelineAbort(true);
                        toast.warning('正在中止流程...');
                      }}
                    >中止流程</button>
                  </div>
                  <p className="text-xs text-amber-600 text-center">請勿關閉此視窗，否則流程會中斷</p>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
      {/* 批次拆分結果 Dialog */}
      {showBatchResult && batchResult && (
        <Dialog open onOpenChange={() => setShowBatchResult(false)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-purple-600" />
                批次拆分完成
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-2">
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-green-50 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold text-green-600">{batchResult.processed}</p>
                  <p className="text-xs text-green-700 mt-1">成功拆分</p>
                </div>
                <div className="bg-gray-50 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold text-gray-500">{batchResult.skipped}</p>
                  <p className="text-xs text-gray-600 mt-1">跳過（已拆分）</p>
                </div>
                <div className="bg-red-50 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold text-red-500">{batchResult.failed}</p>
                  <p className="text-xs text-red-600 mt-1">失敗</p>
                </div>
              </div>
              {batchResult.results.length > 0 && (
                <div className="max-h-60 overflow-y-auto space-y-1">
                  {batchResult.results.map((r: any) => (
                    <div key={r.chapterId} className={`flex items-center justify-between text-sm px-3 py-2 rounded-lg ${
                      r.status === "done" ? "bg-green-50" : "bg-red-50"
                    }`}>
                      <span className="truncate flex-1 mr-2">{r.title}</span>
                      {r.status === "done" ? (
                        <span className="text-green-600 text-xs shrink-0">✓ {r.count} 個子主題</span>
                      ) : (
                        <span className="text-red-500 text-xs shrink-0">✗ {r.error}</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <DialogFooter>
              <Button onClick={() => setShowBatchResult(false)}>確認</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 換算節頁碼：起始頁輸入對話框 */}
      {showRecalcDialog && (
        <Dialog open onOpenChange={() => setShowRecalcDialog(false)}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <RefreshCw className="w-5 h-5 text-violet-600" />
                換算節頁碼
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-2">
              <p className="text-sm text-gray-600">
                請輸入 PDF 正文的起始頁碼（即目錄結束後第一頁內容的頁碼），系統將從此頁開始搜尋節名稱。
              </p>
              <p className="text-xs text-gray-400">
                若留空，系統將自動偵測目錄結束頁。若自動偵測失敗（節頁碼顯示為目錄頁），請手動輸入正確的起始頁。
              </p>
              <div className="flex items-center gap-2">
                <label className="text-sm font-medium text-gray-700 whitespace-nowrap">正文起始頁：</label>
                <input
                  type="number"
                  min={1}
                  placeholder="例如：8"
                  value={recalcContentStartPage}
                  onChange={e => setRecalcContentStartPage(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      setShowRecalcDialog(false);
                      const startPage = recalcContentStartPage ? parseInt(recalcContentStartPage) : undefined;
                      recalcSectionPages.mutate({ id: bookId, manualContentStartPage: startPage });
                    }
                  }}
                  className="border border-gray-300 rounded px-3 py-1.5 text-sm w-28 focus:outline-none focus:ring-2 focus:ring-violet-300"
                />
              </div>
            </div>
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setShowRecalcDialog(false)}>取消</Button>
              <Button
                className="bg-violet-600 hover:bg-violet-700 text-white"
                onClick={() => {
                  setShowRecalcDialog(false);
                  const startPage = recalcContentStartPage ? parseInt(recalcContentStartPage) : undefined;
                  recalcSectionPages.mutate({ id: bookId, manualContentStartPage: startPage });
                }}
              >
                開始換算
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 換算節頁碼詳細結果對話框 */}
      {showRecalcResult && recalcResult && (
        <Dialog open onOpenChange={() => setShowRecalcResult(false)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <RefreshCw className="w-5 h-5 text-violet-600" />
                節頁碼換算結果
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-2">
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-violet-50 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold text-violet-600">{recalcResult.total}</p>
                  <p className="text-xs text-violet-700 mt-1">總節數</p>
                </div>
                <div className="bg-green-50 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold text-green-600">{recalcResult.fixedCount}</p>
                  <p className="text-xs text-green-700 mt-1">成功換算</p>
                </div>
                <div className="bg-red-50 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold text-red-500">{recalcResult.notFoundCount}</p>
                  <p className="text-xs text-red-600 mt-1">未找到頁碼</p>
                </div>
              </div>
              {recalcResult.fixedCount > 0 && (
                <p className="text-sm text-green-700 bg-green-50 rounded p-2">✅ 已成功換算 {recalcResult.fixedCount} 個節的頁碼，請刷新頁面查看結果。</p>
              )}
              {recalcResult.notFoundCount > 0 && (
                <p className="text-xs text-gray-500 bg-amber-50 border border-amber-200 rounded p-2">
                  ⚠️ {recalcResult.notFoundCount} 個節未找到頁碼，可點擊章旁的放大鏡按鈕指定搜尋範圍，或在節頁碼數字上手動輸入。
                </p>
              )}
            </div>
            <DialogFooter>
              <Button onClick={() => setShowRecalcResult(false)}>確認</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 一鍵全書處理 Dialog */}
      {showOneClickDialog && (
        <Dialog open onOpenChange={() => setShowOneClickDialog(false)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-orange-500" />
                一鍵全書處理
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-2">
              <div className="bg-orange-50 border border-orange-200 rounded-lg p-4 text-sm text-orange-800 space-y-2">
                <p className="font-medium">自動逐章完成以下內容：</p>
                <ul className="space-y-1 text-xs list-none">
                  <li>📚 知識點導引學習（導引式對話）</li>
                  <li>❓ 精選考題（每章 {batchQuestionsPerChapter} 題選擇題）</li>
                  <li>💬 精選簡答（Q&A 問答集）</li>
                </ul>
                <p className="text-xs text-orange-600 mt-2">• 失敗的章節會自動跳過，不中斷整體流程</p>
                <p className="text-xs text-orange-600">• 對話進行中可關閉此頁面，處理會在後台繼續</p>
                <p className="text-xs text-orange-600">• 預計時間：依章節數量，大約 5~15 分鐘</p>
              </div>
              {/* 每章題數選擇 */}
              <div className="space-y-2">
                <p className="text-sm font-medium text-gray-700">每章題目數量</p>
                <div className="flex gap-2">
                  {[3, 5, 8, 10, 15].map(n => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => { setBatchQuestionsPerChapter(n); localStorage.setItem('batchQuestionsPerChapter', String(n)); }}
                      className={`flex-1 py-2 rounded-lg border-2 text-sm font-bold transition-all ${
                        batchQuestionsPerChapter === n
                          ? 'bg-blue-500 text-white border-blue-500'
                          : 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
                      }`}
                    >
                      {n}題
                    </button>
                  ))}
                </div>
              </div>
              {/* 難度選擇 */}
              <div className="space-y-2">
                <p className="text-sm font-medium text-gray-700">考題難度</p>
                <div className="grid grid-cols-4 gap-2">
                  {([
                    { value: 'easy' as const, label: '簡單', activeClass: 'bg-green-500 text-white border-green-500', inactiveClass: 'bg-green-50 border-green-300 text-green-700', desc: '基礎概念' },
                    { value: 'medium' as const, label: '中等', activeClass: 'bg-yellow-500 text-white border-yellow-500', inactiveClass: 'bg-yellow-50 border-yellow-300 text-yellow-700', desc: '理解應用' },
                    { value: 'hard' as const, label: '困難', activeClass: 'bg-red-500 text-white border-red-500', inactiveClass: 'bg-red-50 border-red-300 text-red-700', desc: '深度分析' },
                    { value: 'mixed' as const, label: '混合', activeClass: 'bg-purple-500 text-white border-purple-500', inactiveClass: 'bg-purple-50 border-purple-300 text-purple-700', desc: '易中難均衡' },
                  ]).map(opt => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => { setBatchDifficulty(opt.value); localStorage.setItem('batchDifficulty', opt.value); }}
                      className={`flex flex-col items-center py-2 px-1 rounded-lg border-2 text-xs font-medium transition-all ${
                        batchDifficulty === opt.value ? opt.activeClass : opt.inactiveClass
                      }`}
                    >
                      <span className="font-bold">{opt.label}</span>
                      <span className="text-[10px] opacity-80 mt-0.5">{opt.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowOneClickDialog(false)}>取消</Button>
              <Button
                className="bg-orange-500 hover:bg-orange-600 text-white"
                onClick={() => batchProcessBook.mutate({ bookId, difficulty: batchDifficulty, questionsPerChapter: batchQuestionsPerChapter })}
                disabled={batchProcessBook.isPending}
              >
                {batchProcessBook.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />起動中...</> : '確定開始'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 一鍵全書處理 進度顯示區塊 */}
      {/* 查詢中的載入狀態：頁面初載時顯示小指示 */}
      {isProgressLoading && !oneClickProgress && (
        <div className="fixed bottom-4 right-4 z-50 bg-white border border-orange-200 rounded-xl shadow-lg px-4 py-3 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-orange-400" />
          <span className="text-xs text-orange-600">檢查處理進度...</span>
        </div>
      )}
      {showProgressFloat && oneClickProgress && (
        <div className="fixed bottom-4 right-4 z-50 bg-white border border-orange-200 rounded-xl shadow-lg p-4 w-80">
          <div className="flex items-center gap-2 mb-2">
            {oneClickProgress.status === 'running' ? (
              <Loader2 className="w-4 h-4 animate-spin text-orange-500 flex-shrink-0" />
            ) : (
              <CheckCircle className="w-4 h-4 text-green-500 flex-shrink-0" />
            )}
            <span className="text-sm font-medium text-orange-700 flex-1 truncate">
              {oneClickProgress.currentStep || '一鍵全書處理中...'}
            </span>
            <span className="text-xs text-gray-400 flex-shrink-0">{oneClickProgress.current}/{oneClickProgress.total}</span>
          </div>
          {oneClickProgress.currentChapter && (
            <p className="text-xs text-gray-500 mb-2 truncate">章節：{oneClickProgress.currentChapter}</p>
          )}
          <div className="w-full bg-orange-100 rounded-full h-1.5 mb-2">
            <div
              className="bg-orange-500 h-1.5 rounded-full transition-all duration-500"
              style={{ width: oneClickProgress.total > 0 ? `${Math.round(oneClickProgress.current / oneClickProgress.total * 100)}%` : '0%' }}
            />
          </div>
          <div className="flex gap-2 text-xs text-gray-500 mb-3 flex-wrap">
            {(oneClickProgress.successSplit ?? 0) > 0 && <span className="text-purple-600">拆分 ✓{oneClickProgress.successSplit}</span>}
            <span>知識點 ✓{oneClickProgress.successLesson}</span>
            <span>簡答 ✓{oneClickProgress.successQA}</span>
            <span>考題 ✓{oneClickProgress.successQuiz}</span>
            {oneClickProgress.failed > 0 && <span className="text-red-500">失敗 {oneClickProgress.failed}</span>}
          </div>
          {oneClickProgress.status === 'running' && (
            <div className="flex gap-2">
              <button
                onClick={() => cancelBatchProcess.mutate({ bookId })}
                disabled={cancelBatchProcess.isPending}
                className="flex-1 py-1.5 px-3 rounded-lg text-xs font-medium bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 disabled:opacity-50 transition-colors"
              >
                {cancelBatchProcess.isPending ? '終止中...' : '⏹ 終止處理'}
              </button>
              <button
                onClick={() => {
                  cancelBatchProcess.mutate({ bookId }, {
                    onSuccess: () => {
                      setTimeout(() => {
                        batchProcessBook.mutate({ bookId, replaceExisting: true });
                      }, 1500);
                    }
                  });
                }}
                disabled={cancelBatchProcess.isPending || batchProcessBook.isPending}
                className="flex-1 py-1.5 px-3 rounded-lg text-xs font-medium bg-orange-50 text-orange-600 border border-orange-200 hover:bg-orange-100 disabled:opacity-50 transition-colors"
              >
                🔄 全部重來
              </button>
            </div>
          )}
        </div>
      )}

      {/* 批次生成 Q&A 設定 Dialog */}
      {showBatchQADialog && (
        <Dialog open onOpenChange={() => setShowBatchQADialog(false)}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-amber-600" />
                一鍵批次生成 Q&A
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-2">
              <div>
                <Label className="text-sm font-medium">每節生成題數</Label>
                <div className="flex items-center gap-2 mt-2">
                  {[3, 5, 8, 10].map(n => (
                    <button
                      key={n}
                      onClick={() => setBatchQACount(n)}
                      className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${
                        batchQACount === n
                          ? "bg-amber-500 text-white border-amber-500"
                          : "bg-white text-gray-600 border-gray-200 hover:border-amber-300"
                      }`}
                    >
                      {n} 題
                    </button>
                  ))}
                </div>
                <p className="text-xs text-gray-400 mt-1">也可自輸數字：
                  <input
                    type="number" min={1} max={20} value={batchQACount}
                    onChange={e => setBatchQACount(Math.min(20, Math.max(1, parseInt(e.target.value) || 5)))}
                    className="ml-1 w-12 border rounded px-1 text-center text-xs"
                  />
                </p>
              </div>
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox" id="onlySubChapters"
                    checked={batchQAOnlySubChapters}
                    onChange={e => setBatchQAOnlySubChapters(e.target.checked)}
                    className="rounded"
                  />
                  <label htmlFor="onlySubChapters" className="text-sm text-gray-700">只對子主題（節）生成，跳過主章</label>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox" id="forceRegenerate"
                    checked={batchQAForce}
                    onChange={e => setBatchQAForce(e.target.checked)}
                    className="rounded"
                  />
                  <label htmlFor="forceRegenerate" className="text-sm text-gray-700">強制重新生成（覆蓋已有 Q&A）</label>
                </div>
              </div>
              {batchGenerateQA.isPending && progressData && (
                <div className="space-y-2">
                  <div className="flex justify-between text-xs text-gray-600">
                    <span>生成進度</span>
                    <span className="font-medium">{progressData.current} / {progressData.total}</span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2">
                    <div
                      className="bg-amber-500 h-2 rounded-full transition-all duration-500"
                      style={{ width: progressData.total > 0 ? `${Math.round(progressData.current / progressData.total * 100)}%` : '0%' }}
                    />
                  </div>
                  {progressData.currentTitle && (
                    <p className="text-xs text-gray-400 truncate">正在處理：{progressData.currentTitle}</p>
                  )}
                </div>
              )}
              <div className="bg-amber-50 rounded-lg p-3 text-xs text-amber-700">
                ⚠️ 每個章節需要呼叫 AI，內容較多時可能需要幾分鐘。請耐心等待。
              </div>
            </div>
            <DialogFooter className="mt-4">
              <Button variant="outline" onClick={() => setShowBatchQADialog(false)}>取消</Button>
              <Button
                className="bg-amber-500 hover:bg-amber-600 text-white"
                onClick={() => batchGenerateQA.mutate({
                  bookId,
                  questionCount: batchQACount,
                  force: batchQAForce,
                  onlySubChapters: batchQAOnlySubChapters,
                })}
                disabled={batchGenerateQA.isPending}
              >
                {batchGenerateQA.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />生成中...</> : "開始生成"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 批次生成 Q&A 結果 Dialog */}
      {showBatchQAResult && batchQAResult && (
        <Dialog open onOpenChange={() => setShowBatchQAResult(false)}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-amber-600" />
                批次生成 Q&A 完成
              </DialogTitle>
            </DialogHeader>
            <div className="grid grid-cols-3 gap-3 mt-2">
              <div className="bg-green-50 rounded-lg p-3 text-center">
                <p className="text-2xl font-bold text-green-600">{batchQAResult.success}</p>
                <p className="text-xs text-green-700 mt-1">成功生成</p>
              </div>
              <div className="bg-gray-50 rounded-lg p-3 text-center">
                <p className="text-2xl font-bold text-gray-500">{batchQAResult.skipped}</p>
                <p className="text-xs text-gray-600 mt-1">跳過（已有）</p>
              </div>
              <div className="bg-red-50 rounded-lg p-3 text-center">
                <p className="text-2xl font-bold text-red-500">{batchQAResult.failed}</p>
                <p className="text-xs text-red-600 mt-1">失敗</p>
              </div>
            </div>
            <p className="text-sm text-gray-500 mt-3 text-center">共處理 {batchQAResult.total} 個章節</p>
            <DialogFooter className="mt-4">
              <Button onClick={() => setShowBatchQAResult(false)}>確認</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 批次預生成頁面快取 Dialog */}
      {showPageCacheDialog && (
        <Dialog open onOpenChange={() => setShowPageCacheDialog(false)}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Zap className="w-5 h-5 text-orange-600" />
                批次預生成頁面快取
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-2">
              <p className="text-sm text-gray-600">
                為全書每一頁預先生成「整理重點」、「考點」、「用例子解釋」三種 AI 回應，加速學生閱讀時的回應速度。
              </p>
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox" id="pageCacheForce"
                    checked={pageCacheForce}
                    onChange={e => setPageCacheForce(e.target.checked)}
                    className="rounded"
                  />
                  <label htmlFor="pageCacheForce" className="text-sm text-gray-700">強制重新生成（覆蓋已有快取）</label>
                </div>
              </div>
              <div className="bg-orange-50 rounded-lg p-3 text-xs text-orange-700">
                ⚠️ 每頁需呼叫 AI 3 次（整理重點、考點、用例子解釋），全書生成可能需要較長時間。生成在背景執行，可關閉此視窗。
              </div>
            </div>
            <DialogFooter className="mt-4">
              <Button variant="outline" onClick={() => setShowPageCacheDialog(false)}>取消</Button>
              <Button
                className="bg-orange-500 hover:bg-orange-600 text-white"
                onClick={() => batchGeneratePageCache.mutate({
                  bookId,
                  force: pageCacheForce,
                })}
                disabled={batchGeneratePageCache.isPending}
              >
                {batchGeneratePageCache.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />啟動中...</> : '開始生成'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 全書 QA 管理 Modal */}
      {showBookQAManager && (
        <Dialog open onOpenChange={(open) => { if (!open) { setShowBookQAManager(false); setQAManagerEditId(null); } }}>
          <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-purple-600" />
                全書 Q&A 管理 — {book.title}
              </DialogTitle>
            </DialogHeader>
            <div className="flex items-center gap-2 mt-2">
              <input
                type="text"
                placeholder="搜尋問題或答案..."
                value={qaManagerSearch}
                onChange={e => setQAManagerSearch(e.target.value)}
                className="flex-1 border rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-purple-300"
              />
              <Button
                size="sm"
                variant="outline"
                onClick={() => { refetchAllBookQA(); }}
                className="text-purple-600 border-purple-200"
              >
                <RefreshCw className="w-4 h-4 mr-1" />重新整理
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto mt-2 space-y-2 pr-1">
              {!allBookQAData ? (
                <div className="text-center py-8 text-gray-400">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" />
                  載入中...
                </div>
              ) : allBookQAData.length === 0 ? (
                <div className="text-center py-8 text-gray-400">
                  <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p>尚無 Q&A，請先使用「一鍵生成 Q&A」</p>
                </div>
              ) : (() => {
                const chapters = data?.chapters || [];
                const filtered = allBookQAData.filter(qa =>
                  !qaManagerSearch ||
                  qa.question.toLowerCase().includes(qaManagerSearch.toLowerCase()) ||
                  qa.answer.toLowerCase().includes(qaManagerSearch.toLowerCase())
                );
                // 按章節分組
                const grouped = filtered.reduce((acc: Record<number, typeof filtered>, qa) => {
                  if (!acc[qa.chapterId]) acc[qa.chapterId] = [];
                  acc[qa.chapterId].push(qa);
                  return acc;
                }, {});
                return Object.entries(grouped).map(([chIdStr, qas]) => {
                  const chId = parseInt(chIdStr);
                  const chapter = chapters.find((c: any) => c.id === chId);
                  return (
                    <div key={chId} className="border rounded-lg overflow-hidden">
                      <div className="bg-purple-50 px-3 py-2 flex items-center justify-between">
                        <span className="text-sm font-medium text-purple-800">
                          {chapter ? chapter.title : `章節 #${chId}`}
                        </span>
                        <span className="text-xs text-purple-500">{qas.length} 題</span>
                      </div>
                      <div className="divide-y">
                        {qas.map(qa => (
                          <div key={qa.id} className="p-3">
                            {qaManagerEditId === qa.id ? (
                              <div className="space-y-2">
                                <div>
                                  <label className="text-xs text-gray-500 mb-1 block">問題</label>
                                  <textarea
                                    value={qaManagerEditQ}
                                    onChange={e => setQAManagerEditQ(e.target.value)}
                                    className="w-full border rounded px-2 py-1 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-purple-300"
                                    rows={2}
                                  />
                                </div>
                                <div>
                                  <label className="text-xs text-gray-500 mb-1 block">答案</label>
                                  <textarea
                                    value={qaManagerEditA}
                                    onChange={e => setQAManagerEditA(e.target.value)}
                                    className="w-full border rounded px-2 py-1 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-purple-300"
                                    rows={3}
                                  />
                                </div>
                                <div className="flex gap-2">
                                  <Button
                                    size="sm"
                                    className="bg-purple-600 hover:bg-purple-700 text-white"
                                    onClick={() => updateQA.mutate({ qaId: qa.id, question: qaManagerEditQ, answer: qaManagerEditA }, {
                                      onSuccess: () => { setQAManagerEditId(null); toast.success('已更新'); }
                                    })}
                                    disabled={updateQA.isPending}
                                  >
                                    {updateQA.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : '儲存'}
                                  </Button>
                                  <Button size="sm" variant="outline" onClick={() => setQAManagerEditId(null)}>取消</Button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex gap-2">
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-medium text-gray-800 mb-1">Q: {qa.question}</p>
                                  <p className="text-sm text-gray-600">A: {qa.answer}</p>
                                </div>
                                <div className="flex flex-col gap-1 flex-shrink-0">
                                  <button
                                    onClick={() => { setQAManagerEditId(qa.id); setQAManagerEditQ(qa.question); setQAManagerEditA(qa.answer); }}
                                    className="p-1 text-gray-400 hover:text-purple-600 rounded"
                                    title="編輯"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => { if (confirm('確定刪除此 Q&A？')) deleteQAItem.mutate({ qaId: qa.id }, { onSuccess: () => toast.success('已刪除') }); }}
                                    className="p-1 text-gray-400 hover:text-red-500 rounded"
                                    title="刪除"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                        {/* 新增 QA */}
                        {newQAChapterId === chId ? (
                          <div className="p-3 bg-green-50 space-y-2">
                            <div>
                              <label className="text-xs text-gray-500 mb-1 block">新問題</label>
                              <textarea
                                value={newQAQ}
                                onChange={e => setNewQAQ(e.target.value)}
                                placeholder="輸入問題..."
                                className="w-full border rounded px-2 py-1 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-green-300"
                                rows={2}
                              />
                            </div>
                            <div>
                              <label className="text-xs text-gray-500 mb-1 block">新答案</label>
                              <textarea
                                value={newQAA}
                                onChange={e => setNewQAA(e.target.value)}
                                placeholder="輸入答案..."
                                className="w-full border rounded px-2 py-1 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-green-300"
                                rows={3}
                              />
                            </div>
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                className="bg-green-600 hover:bg-green-700 text-white"
                                onClick={() => addQAItem.mutate({ bookId, chapterId: chId, question: newQAQ, answer: newQAA }, {
                                  onSuccess: () => { setNewQAChapterId(null); setNewQAQ(''); setNewQAA(''); toast.success('已新增'); }
                                })}
                                disabled={!newQAQ.trim() || !newQAA.trim() || addQAItem.isPending}
                              >
                                {addQAItem.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : '新增'}
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => { setNewQAChapterId(null); setNewQAQ(''); setNewQAA(''); }}>取消</Button>
                            </div>
                          </div>
                        ) : (
                          <div className="p-2">
                            <button
                              onClick={() => { setNewQAChapterId(chId); setNewQAQ(''); setNewQAA(''); }}
                              className="w-full text-xs text-green-600 hover:text-green-700 border border-dashed border-green-300 hover:border-green-400 rounded py-1.5 transition-colors"
                            >
                              + 新增 Q&A
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
            <DialogFooter className="mt-4 border-t pt-3">
              <div className="flex items-center gap-2 text-xs text-gray-500 mr-auto">
                共 {allBookQAData?.length ?? 0} 題 Q&A
              </div>
              <Button variant="outline" onClick={() => setShowBookQAManager(false)}>關閉</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* MD 預覽 Dialog */}
      {showMdPreview && (
        <Dialog open onOpenChange={(open) => { if (!open) { setShowMdPreview(false); setMdViewMode('rendered'); } }}>
          <DialogContent className="max-w-5xl max-h-[90vh] flex flex-col">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-teal-600" />
                第 {mdPreviewPage} 頁 MD 內容預覽
              </DialogTitle>
            </DialogHeader>
            {/* 模式切換 + 頁碼切換列 */}
            <div className="flex items-center gap-2 border-b pb-2">
              <div className="flex rounded border overflow-hidden text-xs">
                <button
                  onClick={() => setMdViewMode('rendered')}
                  className={`px-3 py-1 transition-colors ${
                    mdViewMode === 'rendered' ? 'bg-teal-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'
                  }`}
                >渲染預覽</button>
                <button
                  onClick={() => setMdViewMode('raw')}
                  className={`px-3 py-1 transition-colors border-l ${
                    mdViewMode === 'raw' ? 'bg-gray-700 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'
                  }`}
                >原始 MD</button>
                <button
                  onClick={() => setMdViewMode('clean')}
                  className={`px-3 py-1 transition-colors border-l ${
                    mdViewMode === 'clean' ? 'bg-purple-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'
                  }`}
                >清洗對比</button>
              </div>
              <div className="flex gap-1 flex-wrap flex-1">
                {(mdProgressData?.donePageSet ?? []).slice(0, 30).map((p) => (
                  <button
                    key={`md-page-${p}`}
                    onClick={() => setMdPreviewPage(p)}
                    className={`px-2 py-0.5 text-xs rounded border transition-colors ${
                      mdPreviewPage === p
                        ? 'bg-teal-600 text-white border-teal-600'
                        : 'bg-white text-gray-600 border-gray-200 hover:border-teal-400'
                    }`}
                  >
                    {p}
                  </button>
                ))}
                {(mdProgressData?.donePageSet?.length ?? 0) > 30 && (
                  <span className="text-xs text-gray-400 self-center">… 共 {mdProgressData?.donePageSet?.length} 頁</span>
                )}
              </div>
            </div>
            {/* 內容區 */}
            <div className="flex-1 overflow-y-auto">
              {mdPreviewLoading ? (
                <div className="flex items-center justify-center h-32">
                  <Loader2 className="w-6 h-6 animate-spin text-teal-500" />
                  <span className="ml-2 text-gray-500">載入中...</span>
                </div>
              ) : mdPreviewData ? (
                <>
                  {/* 渲染預覽模式 */}
                  {mdViewMode === 'rendered' && (
                    <div className="prose max-w-none p-2">
                      <MarkdownRenderer>{mdPreviewData.markdown ?? ''}</MarkdownRenderer>
                      <p className="text-xs text-gray-400 mt-4 border-t pt-2">
                        建庫時間：{mdPreviewData.updatedAt ? new Date(mdPreviewData.updatedAt).toLocaleString() : '-'}
                      </p>
                    </div>
                  )}
                  {/* 原始 MD 模式 */}
                  {mdViewMode === 'raw' && (
                    <pre className="text-xs bg-gray-50 p-3 rounded whitespace-pre-wrap break-words font-mono h-full">{mdPreviewData.markdown ?? ''}</pre>
                  )}
                  {/* 清洗對比模式 */}
                  {mdViewMode === 'clean' && (
                    <div className="grid grid-cols-2 divide-x h-full">
                      <div className="p-3">
                        <div className="text-xs font-semibold text-red-600 mb-2">✖ 原始（含 MD 格式）</div>
                        <pre className="text-xs bg-red-50 p-2 rounded whitespace-pre-wrap break-words font-mono">{mdPreviewData.markdown ?? ''}</pre>
                      </div>
                      <div className="p-3">
                        <div className="text-xs font-semibold text-green-600 mb-2">✔ 清洗後（純文字）</div>
                        <pre className="text-xs bg-green-50 p-2 rounded whitespace-pre-wrap break-words font-mono">{cleanMarkdownForPreview(mdPreviewData.markdown ?? '')}</pre>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex items-center justify-center h-32 text-gray-400">
                  <p>此頁尚未建庫</p>
                </div>
              )}
            </div>
            <DialogFooter className="mt-2 border-t pt-2">
              <Button variant="outline" onClick={() => { setShowMdPreview(false); setMdViewMode('rendered'); }}>關閉</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* MD 清洗預覽 Dialog */}
      {showCleanPreview && (
        <Dialog open onOpenChange={(open) => { if (!open) setShowCleanPreview(false); }}>
          <DialogContent className="max-w-5xl max-h-[90vh] flex flex-col">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Eraser className="w-5 h-5 text-purple-600" />
                考古題 MD 清洗預覽
              </DialogTitle>
              <DialogDescription>
                左欄為原始 MD 格式，右欄為清洗後純文字。確認清洗效果後，點「套用清洗」將更新資料庫中的題目。
              </DialogDescription>
            </DialogHeader>
            <div className="flex items-center gap-3 border-b pb-2">
              <span className="text-sm text-gray-600">預覽題數：</span>
              <select
                className="text-sm border rounded px-2 py-1"
                value={cleanPreviewLimit}
                onChange={(e) => setCleanPreviewLimit(Number(e.target.value))}
              >
                {[10, 20, 50, 100].map(n => <option key={n} value={n}>{n} 題</option>)}
              </select>
              <Button size="sm" variant="outline" onClick={() => refetchCleanPreview()} disabled={cleanPreviewLoading}>
                {cleanPreviewLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                <span className="ml-1">重新載入</span>
              </Button>
              {cleanPreviewData && (
                <span className="text-xs text-gray-500 ml-auto">共 {cleanPreviewData.total} 題，預覽 {cleanPreviewData.items.length} 題</span>
              )}
            </div>
            <div className="flex-1 overflow-y-auto">
              {cleanPreviewLoading ? (
                <div className="flex items-center justify-center h-32">
                  <Loader2 className="w-6 h-6 animate-spin text-purple-500" />
                  <span className="ml-2 text-gray-500">載入中...</span>
                </div>
              ) : cleanPreviewData?.items.length === 0 ? (
                <div className="flex items-center justify-center h-32 text-gray-400">
                  <p>此書本尚無考古題</p>
                </div>
              ) : (
                <div className="space-y-4 p-2">
                  {cleanPreviewData?.items.map((item, idx) => (
                    <div key={item.id} className="border rounded-lg overflow-hidden">
                      <div className="bg-gray-100 px-3 py-1 text-xs text-gray-600 font-medium">
                        #{idx + 1} 題目 ID: {item.id}
                      </div>
                      <div className="grid grid-cols-2 divide-x">
                        {/* 左欄：原始 */}
                        <div className="p-3">
                          <div className="text-xs font-semibold text-red-600 mb-2">✖ 原始（含 MD 格式）</div>
                          <div className="text-xs text-gray-700 mb-1 font-medium">題目：</div>
                          <pre className="text-xs bg-red-50 p-2 rounded whitespace-pre-wrap break-words font-mono">{item.original.question}</pre>
                          {item.original.options.length > 0 && (
                            <>
                              <div className="text-xs text-gray-700 mt-2 mb-1 font-medium">選項：</div>
                              {item.original.options.map((opt, i) => (
                                <pre key={i} className="text-xs bg-red-50 p-1 rounded whitespace-pre-wrap break-words font-mono mb-1">{opt}</pre>
                              ))}
                            </>
                          )}
                        </div>
                        {/* 右欄：清洗後 */}
                        <div className="p-3">
                          <div className="text-xs font-semibold text-green-600 mb-2">✔ 清洗後（純文字）</div>
                          <div className="text-xs text-gray-700 mb-1 font-medium">題目：</div>
                          <pre className="text-xs bg-green-50 p-2 rounded whitespace-pre-wrap break-words font-mono">{item.cleaned.question}</pre>
                          {item.cleaned.options.length > 0 && (
                            <>
                              <div className="text-xs text-gray-700 mt-2 mb-1 font-medium">選項：</div>
                              {item.cleaned.options.map((opt, i) => (
                                <pre key={i} className="text-xs bg-green-50 p-1 rounded whitespace-pre-wrap break-words font-mono mb-1">{opt}</pre>
                              ))}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <DialogFooter className="mt-2 border-t pt-2 flex items-center gap-2">
              <Button variant="outline" onClick={() => setShowCleanPreview(false)}>關閉</Button>
              <Button
                className="bg-purple-600 hover:bg-purple-700 text-white"
                onClick={() => {
                  if (window.confirm(`確定要將此書本所有考古題套用 MD 清洗？此操作不可還原。`))
                    applyCleanMutation.mutate({ bookId });
                }}
                disabled={applyCleanMutation.isPending}
              >
                {applyCleanMutation.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />清洗中...</> : <><Eraser className="w-4 h-4 mr-1" />套用清洗（更新資料庫）</>}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 分割畫面 */}
      <div className="flex flex-1 overflow-hidden">
        {/* 左側：PDF 預覽（懶加載） */}
        <div className="w-3/5 border-r overflow-hidden flex flex-col">
          {pdfVisible ? (
            <Suspense fallback={<div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-gray-400" /></div>}>
              <PdfViewer
                url={book.pdfUrl}
                externalPage={currentPage}
                onPageChange={setCurrentPage}
                splitPageMode={(bookPagesSummary?.splitPageCount ?? 0) > 0}
                splitTotalPages={book.totalPages}
                bookId={bookId}
                allowTextSelection={true}
              />
            </Suspense>
          ) : (
            <div className="flex flex-col items-center justify-center h-full bg-gray-50 gap-4">
              <FileText className="w-16 h-16 text-gray-300" />
              <div className="text-center">
                <p className="text-gray-500 font-medium mb-1">PDF 預覽（未載入）</p>
                <p className="text-xs text-gray-400 mb-4">預設不載入 PDF，可加快頁面開啟速度</p>
                <Button
                  onClick={() => setPdfVisible(true)}
                  className="bg-blue-600 hover:bg-blue-700 text-white"
                >
                  <Eye className="w-4 h-4 mr-2" />
                  載入 PDF 預覽
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* 右側：章節編輯 */}
        <div className="w-2/5 flex flex-col overflow-hidden">
          <ChapterEditor
            bookId={bookId}
            totalPages={book.totalPages}
            currentPdfPage={currentPage}
            pageOffset={effectivePageOffset}
            onJumpToPage={(page) => { setPdfVisible(true); setCurrentPage(page + effectivePageOffset); }}
            onRefresh={() => refetch()}
            isPollingPageCache={isPollingPageCache}
            pageCacheProgress={pageCacheProgress}
            setShowPageCacheDialog={setShowPageCacheDialog}
            onShowCleanPreview={() => setShowCleanPreview(true)}
          />
        </div>
      </div>
    </div>
    {/* 📚 題庫管理 Dialog */}
    {showQuestionBankDialog && (
      <BookQuestionBankFullscreen
        bookId={bookId}
        bookTitle={book.title}
        pdfUrl={book.pdfUrl || ''}
        splitPageMode={(bookPagesSummary?.splitPageCount ?? 0) > 0}
        splitTotalPages={book.totalPages}
        onClose={() => setShowQuestionBankDialog(false)}
      />
    )}
    </>
  );
}

// ===== 全螢幕分割畫面：題庫管理 =====
function BookQuestionBankFullscreen({
  bookId, bookTitle, pdfUrl, splitPageMode, splitTotalPages, onClose
}: { bookId: number; bookTitle: string; pdfUrl: string; splitPageMode: boolean; splitTotalPages?: number; onClose: () => void }) {
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfPageTs, setPdfPageTs] = useState(0);

  function jumpToPdfPage(page: number) {
    setPdfPage(page);
    setPdfPageTs(Date.now());
  }

  return (
    <div className="fixed inset-0 z-50 bg-white flex flex-col" style={{ overflow: 'hidden' }}>
      {/* 頂部標題列 */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b bg-white shrink-0">
        <div className="flex items-center gap-3">
          <button onClick={onClose} className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 px-2 py-1 rounded hover:bg-gray-100">
            <X className="w-4 h-4" />關閉
          </button>
          <div className="w-px h-5 bg-gray-200" />
          <BookOpenCheck className="w-5 h-5 text-emerald-600" />
          <span className="font-semibold text-gray-800">題庫管理</span>
          <span className="text-sm text-gray-500">— {bookTitle}</span>
        </div>
        <div className="text-xs text-gray-400">💡 點擊題目可跳至對應 PDF 頁碼，點『✑ 編輯』可修改內容</div>
      </div>
      {/* 左右分割 */}
      <div className="flex flex-1" style={{ overflow: 'hidden' }}>
        {/* 左側 PDF */}
        <div className="border-r flex flex-col" style={{ width: '58%', overflow: 'hidden' }}>
          <div className="px-3 py-1.5 border-b bg-gray-50 flex items-center justify-between shrink-0">
            <span className="text-xs text-gray-500 font-medium">📄 PDF 預覽</span>
            <div className="flex items-center gap-1">
              <button className="text-xs text-gray-500 hover:text-gray-700 px-2 py-0.5 rounded hover:bg-gray-100" onClick={() => jumpToPdfPage(Math.max(1, pdfPage - 1))}>← 上頁</button>
              <span className="text-xs text-gray-600 font-medium">第 {pdfPage} 頁</span>
              <button className="text-xs text-gray-500 hover:text-gray-700 px-2 py-0.5 rounded hover:bg-gray-100" onClick={() => jumpToPdfPage(pdfPage + 1)}>下頁 →</button>
            </div>
          </div>
          <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden' }}>
            {pdfUrl ? (
              <Suspense fallback={<div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-gray-400" /></div>}>
                <PdfViewer url={pdfUrl} externalPage={pdfPage} externalPageTs={pdfPageTs} onPageChange={setPdfPage} splitPageMode={splitPageMode} splitTotalPages={splitTotalPages} bookId={bookId} />
              </Suspense>
            ) : (
              <div className="flex items-center justify-center h-full text-gray-400 text-sm">此書本尚未上傳 PDF</div>
            )}
          </div>
        </div>
        {/* 右側題庫管理 */}
        <div className="flex flex-col" style={{ width: '42%', overflow: 'hidden' }}>
          <BookQuestionBankPanel bookId={bookId} bookTitle={bookTitle} pdfUrl={pdfUrl} onJumpPage={jumpToPdfPage} />
        </div>
      </div>
    </div>
  );
}

// ===== 書本題庫管理面板 =====
function QuestionList({ questions, onDelete, onBatchDelete, onEdit, onJumpPage }: {
  questions: any[];
  onDelete: (id: number) => void;
  onBatchDelete?: (ids: number[]) => void;
  onEdit?: (q: any) => void;
  onJumpPage?: (page: number) => void;
}) {
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const allSelected = questions.length > 0 && selectedIds.size === questions.length;
  const someSelected = selectedIds.size > 0 && !allSelected;
  const checkAllRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (checkAllRef.current) checkAllRef.current.indeterminate = someSelected; }, [someSelected]);

  function toggleSelect(id: number) {
    setSelectedIds(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });
  }
  function toggleAll() {
    setSelectedIds(allSelected ? new Set() : new Set(questions.map((q: any) => q.id)));
  }

  return (
    <div className="space-y-2 pr-1">
      <div className="flex items-center gap-2 pb-1 border-b border-gray-100">
        <input type="checkbox" ref={checkAllRef} checked={allSelected} onChange={toggleAll} className="w-4 h-4 rounded accent-emerald-600 cursor-pointer" />
        <span className="text-xs text-gray-500">{selectedIds.size > 0 ? `已選 ${selectedIds.size} 題` : `全選（共 ${questions.length} 題）`}</span>
        {selectedIds.size > 0 && onBatchDelete && (
          <button className="ml-auto flex items-center gap-1 text-xs text-red-600 border border-red-200 rounded px-2 py-1 hover:bg-red-50"
            onClick={() => { if (confirm(`確定刪除選取的 ${selectedIds.size} 題？此操作無法復原`)) { onBatchDelete(Array.from(selectedIds)); setSelectedIds(new Set()); } }}>
            <Trash2 className="w-3.5 h-3.5" />批次刪除 {selectedIds.size} 題
          </button>
        )}
      </div>
      {questions.map((q: any, i: number) => {
        const isOpen = expandedId === q.id;
        // 支援陣列格式 ["A選項", "B選項"] 和物件格式 {A: '...', B: '...'}
        let optsArr: string[] = [];
        try {
          const raw = typeof q.options === 'string' ? JSON.parse(q.options) : q.options;
          if (Array.isArray(raw)) {
            optsArr = raw;
          } else if (raw && typeof raw === 'object') {
            optsArr = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map(k => raw[k] || '').filter(Boolean);
          }
        } catch {}
        const answerLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
        const correctLetter = q.answer || (q.correctIndex !== undefined ? answerLetters[q.correctIndex] : 'A');
        const isSelected = selectedIds.has(q.id);
        return (
          <div key={q.id} className={`border rounded-lg bg-white transition-all ${isSelected ? 'border-red-200 bg-red-50/30' : isOpen ? 'border-emerald-300 shadow-sm' : 'border-gray-100 hover:border-gray-200'}`}>
            <div className="flex items-start gap-2 p-3">
              <input type="checkbox" checked={isSelected} onChange={() => toggleSelect(q.id)} className="mt-1 w-4 h-4 rounded accent-red-500 cursor-pointer shrink-0" />
              <div className="flex-1 min-w-0 cursor-pointer" onClick={() => { setExpandedId(isOpen ? null : q.id); if (!isOpen && q.sourcePage && onJumpPage) onJumpPage(q.sourcePage); }}>
                <div className="flex items-start gap-1">
                  <span className="shrink-0 w-5 h-5 rounded-full bg-gray-100 text-gray-600 text-xs font-bold flex items-center justify-center mt-0.5">{i + 1}</span>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-gray-800 font-medium leading-snug">{q.question}</div>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      {correctLetter && <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5">✔ 答案：{correctLetter}</span>}
                      {q.sourcePage && <button className="text-xs text-blue-500 hover:text-blue-700 hover:underline" onClick={e => { e.stopPropagation(); if (onJumpPage) onJumpPage(q.sourcePage); }}>📄 第 {q.sourcePage} 頁</button>}
                      <span className="text-xs text-gray-400">{optsArr.length} 選項</span>
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {onEdit && <button className="text-xs text-blue-500 hover:text-blue-700 px-2 py-1 rounded hover:bg-blue-50" onClick={e => { e.stopPropagation(); onEdit(q); }}>✏️</button>}
                <button className="text-xs text-gray-400 hover:text-gray-600 px-1.5 py-1 rounded hover:bg-gray-100" onClick={() => setExpandedId(isOpen ? null : q.id)}>{isOpen ? '▲' : '▼'}</button>
                <button className="text-red-400 hover:text-red-600 hover:bg-red-50 p-1.5 rounded" onClick={e => { e.stopPropagation(); if (confirm('確定刪除此題目？')) onDelete(q.id); }}><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            </div>
            {isOpen && (
              <div className="px-3 pb-3 space-y-2 border-t border-gray-50 pt-2">
                {optsArr.length > 0 && (
                  <div className="grid grid-cols-1 gap-1">
                    {optsArr.map((optText: string, idx: number) => {
                      const letter = answerLetters[idx] || String(idx);
                      const isCorrect = letter === correctLetter;
                      return (
                        <div key={idx} className={`flex gap-2 items-start rounded px-2 py-1 text-xs ${isCorrect ? 'bg-emerald-50 border border-emerald-200' : 'bg-gray-50'}`}>
                          <span className={`shrink-0 font-bold w-4 ${isCorrect ? 'text-emerald-600' : 'text-gray-500'}`}>{letter}.</span>
                          <span className={isCorrect ? 'text-emerald-700 font-medium' : 'text-gray-700'}>{optText}</span>
                          {isCorrect && <span className="ml-auto shrink-0 text-emerald-500">✔</span>}
                        </div>
                      );
                    })}
                  </div>
                )}
                {q.explanation && (
                  <div className="bg-amber-50 border border-amber-100 rounded px-2 py-1.5">
                    <span className="text-xs font-semibold text-amber-700">💡 解析：</span>
                    <span className="text-xs text-amber-800 ml-1">{q.explanation}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function PromptSection({ pageFrom, setPageFrom, pageTo, setPageTo }: {
  pageFrom: string; setPageFrom: (v: string) => void;
  pageTo: string; setPageTo: (v: string) => void;
}) {
  const [mode, setMode] = useState<'gemini' | 'chatgpt' | 'aistudio'>('gemini');

  const BASE_PROMPT = `請閱讀這份 PDF 中的所有選擇題，將每一道題目完整提取，輸出為 JSON 陣列格式，不要加任何說明文字。

輸出格式：
[{"question_number":1,"question":"題目內容","options":{"A":"選項一","B":"選項二","C":"選項三","D":"選項四"},"answer":"A","explanation":"解析","source_page":頁碼}]

注意：
- 每選項不要加 A. B. C. D. 前綴
- answer 填寫正確答案的字母（A/B/C/D）
- explanation 填寫解析，若無則填空字串
- source_page 填寫題目所在頁碼
- 不要遗漏任何選擇題，包括內嵌在文章中的題目`;

  const GEMINI_PROMPT_1 = `我會上傳一份 PDF，請先確認你已經收到並能閱讀它。我將在下一步告訴你要提取的頁碼範圍。`;
  const GEMINI_PROMPT_2 = `${BASE_PROMPT}\n\n請處理整份 PDF 的所有頁面。`;
  const GEMINI_PROMPT_2_PAGES = `${BASE_PROMPT}\n\n請只處理第 ${pageFrom} 頁到第 ${pageTo} 頁的內容。`;

  const CHATGPT_PROMPT_1 = `我會上傳一份 PDF，請先確認你已經收到並能閱讀它。我將在下一步告訴你要提取的頁碼範圍。`;
  const CHATGPT_PROMPT_2 = `${BASE_PROMPT}\n\n請只處理第 ${pageFrom || '?'} 頁到第 ${pageTo || '?'} 頁的內容。請確保 JSON 完整輸出，不要截斷。`;

  const AISTUDIO_PROMPT = `${BASE_PROMPT}${(pageFrom || pageTo) ? `\n\n請只處理第 ${pageFrom || '?'} 頁到第 ${pageTo || '?'} 頁的內容。` : ''}`;

  const modeConfig = {
    gemini: {
      label: '🟢 Gemini Advanced',
      color: 'bg-green-600 hover:bg-green-700',
      border: 'border-green-200 bg-green-50',
      text: 'text-green-800',
      subtext: 'text-green-600',
      tip: 'Gemini 1.5 Pro 支援超長 PDF，可一次處理整本書，效果最佳！',
      showPages: false,
    },
    chatgpt: {
      label: '🔵 ChatGPT Plus',
      color: 'bg-blue-600 hover:bg-blue-700',
      border: 'border-blue-200 bg-blue-50',
      text: 'text-blue-800',
      subtext: 'text-blue-600',
      tip: '建議每次處理 15~20 頁，分兩段 Prompt 送出效果更穩定。',
      showPages: true,
    },
    aistudio: {
      label: '🔵 Google AI Studio',
      color: 'bg-indigo-600 hover:bg-indigo-700',
      border: 'border-indigo-200 bg-indigo-50',
      text: 'text-indigo-800',
      subtext: 'text-indigo-600',
      tip: '建議每次處理 20~30 頁，避免漏題。',
      showPages: true,
    },
  };
  const cfg = modeConfig[mode];

  function copy(text: string, label: string) {
    navigator.clipboard.writeText(text).then(() => toast.success(`已複製 ${label}！`));
  }

  return (
    <div className={`rounded-xl border p-4 space-y-3 ${cfg.border}`}>
      <div className={`font-medium text-sm ${cfg.text}`}>① 選擇 AI 工具並複製 Prompt</div>

      {/* 工具切換 */}
      <div className="flex gap-2 flex-wrap">
        {(['gemini', 'chatgpt', 'aistudio'] as const).map(m => (
          <button key={m} onClick={() => setMode(m)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
              mode === m ? `${modeConfig[m].color} text-white border-transparent` : 'bg-white border-gray-200 text-gray-600 hover:border-gray-300'
            }`}>
            {modeConfig[m].label}
          </button>
        ))}
      </div>

      <p className={`text-xs ${cfg.subtext}`}>{cfg.tip}</p>

      {/* Gemini 模式：兩段 Prompt */}
      {mode === 'gemini' && (
        <div className="space-y-2">
          <div className="flex gap-2">
            <button onClick={() => copy(GEMINI_PROMPT_1, 'Prompt 第一段')}
              className={`flex-1 h-9 rounded-md text-white text-sm font-medium transition-colors ${cfg.color}`}>
              📋 複製第一段 Prompt（先送）
            </button>
            <button onClick={() => copy(GEMINI_PROMPT_2, 'Prompt 第二段（全書）')}
              className={`flex-1 h-9 rounded-md text-white text-sm font-medium transition-colors ${cfg.color}`}>
              📋 複製第二段 Prompt（全書）
            </button>
          </div>
          <div className={`text-xs ${cfg.subtext} bg-white rounded-md p-2 border border-green-100`}>
            <strong>使用步驟：</strong>① 上傳 PDF → ② 送第一段 → ③ 收到確認後送第二段 → ④ 複製 JSON
          </div>
        </div>
      )}

      {/* ChatGPT 模式：兩段 Prompt + 頁碼 */}
      {mode === 'chatgpt' && (
        <div className="space-y-2">
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
            <div>
              <Label className={`text-xs mb-1 block ${cfg.text}`}>起始頁</Label>
              <input type="number" placeholder="如：1" value={pageFrom}
                onChange={e => setPageFrom(e.target.value)}
                className="w-full h-9 rounded-md border border-blue-200 bg-white px-2 text-sm" />
            </div>
            <div className="pb-2 text-blue-400 text-sm">~</div>
            <div>
              <Label className={`text-xs mb-1 block ${cfg.text}`}>結束頁</Label>
              <input type="number" placeholder="如：20" value={pageTo}
                onChange={e => setPageTo(e.target.value)}
                className="w-full h-9 rounded-md border border-blue-200 bg-white px-2 text-sm" />
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={() => copy(CHATGPT_PROMPT_1, 'Prompt 第一段')}
              className={`flex-1 h-9 rounded-md text-white text-sm font-medium transition-colors ${cfg.color}`}>
              📋 複製第一段（先送）
            </button>
            <button onClick={() => copy(CHATGPT_PROMPT_2, `Prompt 第二段 P${pageFrom||'?'}-${pageTo||'?'}`)}
              className={`flex-1 h-9 rounded-md text-white text-sm font-medium transition-colors ${cfg.color}`}>
              📋 複製第二段（P{pageFrom||'?'}-{pageTo||'?'}）
            </button>
          </div>
          <div className={`text-xs ${cfg.subtext} bg-white rounded-md p-2 border border-blue-100`}>
            <strong>使用步驟：</strong>① 上傳 PDF → ② 送第一段 → ③ 收到確認後送第二段（含頁碼）→ ④ 複製 JSON
          </div>
        </div>
      )}

      {/* AI Studio 模式：單一 Prompt + 頁碼 */}
      {mode === 'aistudio' && (
        <div className="space-y-2">
          <div className="grid grid-cols-[1fr_auto_1fr_2fr] items-end gap-2">
            <div>
              <Label className={`text-xs mb-1 block ${cfg.text}`}>起始頁</Label>
              <input type="number" placeholder="如：1" value={pageFrom}
                onChange={e => setPageFrom(e.target.value)}
                className="w-full h-9 rounded-md border border-indigo-200 bg-white px-2 text-sm" />
            </div>
            <div className="pb-2 text-indigo-400 text-sm">~</div>
            <div>
              <Label className={`text-xs mb-1 block ${cfg.text}`}>結束頁</Label>
              <input type="number" placeholder="如：30" value={pageTo}
                onChange={e => setPageTo(e.target.value)}
                className="w-full h-9 rounded-md border border-indigo-200 bg-white px-2 text-sm" />
            </div>
            <div>
              <button onClick={() => copy(AISTUDIO_PROMPT, `Prompt${(pageFrom||pageTo)?` P${pageFrom||'?'}-${pageTo||'?'}`:''}`)}
                className={`w-full h-9 rounded-md text-white text-sm font-medium transition-colors whitespace-nowrap ${cfg.color}`}>
                📋 複製 Prompt{(pageFrom||pageTo) ? ` (P${pageFrom||'?'}-${pageTo||'?'})` : ''}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function BookQuestionBankPanel({ bookId, pdfUrl, onJumpPage }: { bookId: number; bookTitle: string; pdfUrl?: string; onJumpPage?: (page: number) => void }) {
  const [selectedSetId, setSelectedSetId] = useState<number | null>(null);
  const [showCreateSet, setShowCreateSet] = useState(false);
  const [newSetTitle, setNewSetTitle] = useState('');
  const [newSetSubject, setNewSetSubject] = useState('');
  const [newSetYear, setNewSetYear] = useState('');
  const [jsonInput, setJsonInput] = useState('');
  const [jsonFile, setJsonFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<{ count: number; firstFew: any[]; truncatedWarning?: string } | null>(null);
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [questionFilter, setQuestionFilter] = useState('');
  const [pageFrom, setPageFrom] = useState('');
  const [pageTo, setPageTo] = useState('');
  const [batchLog, setBatchLog] = useState<{ pages: string; count: number; time: string }[]>([]);
  const [editingQuestion, setEditingQuestion] = useState<any | null>(null);
  const [showAiScanDialog, setShowAiScanDialog] = useState(false);
  // 關聯書本 Dialog
  const [linkDialogSetId, setLinkDialogSetId] = useState<number | null>(null);
  const [linkSelectedBookIds, setLinkSelectedBookIds] = useState<number[]>([]);
  // 引入其他題庫集 Dialog
  const [showImportSetDialog, setShowImportSetDialog] = useState(false);
  const [importSetSearch, setImportSetSearch] = useState('');
  const [aiScanFrom, setAiScanFrom] = useState('');
  const [aiScanTo, setAiScanTo] = useState('');
  const [aiScanProgress, setAiScanProgress] = useState<{ current: number; total: number; results: Array<{ page: number; saved: number; error?: string }> } | null>(null);
  const [editQuestion, setEditQuestion] = useState('');
  const [editOptions, setEditOptions] = useState<string[]>(['', '', '', '']);
  const [editAnswer, setEditAnswer] = useState('A');
  const [editExplanation, setEditExplanation] = useState('');

  const { data: sets, refetch: refetchSets } = trpc.questionBankAdmin.listSets.useQuery({ bookId });
  // 所有題庫集（供引入其他題庫集使用）
  const { data: allSets = [] } = trpc.questionBankAdmin.listSets.useQuery({});
  // 所有書本列表（供關聯書本選擇器使用）
  const { data: allBooks = [] } = trpc.smartBookAdmin.list.useQuery();
  // 引入其他題庫集到此書本
  const importSetToBookMutation = trpc.questionBankAdmin.addBookLink.useMutation({
    onSuccess: (data) => {
      if ((data as any).alreadyExists) {
        toast.info('此題庫集已關聯到此書本');
      } else {
        toast.success('✅ 題庫集已引入此書本');
      }
      refetchSets();
      setShowImportSetDialog(false);
    },
    onError: (err) => toast.error('引入失敗：' + err.message),
  });
  // 目前選中題庫集的已關聯書本
  const { data: currentBookLinks = [], refetch: refetchBookLinks } = trpc.questionBankAdmin.getBookLinks.useQuery(
    { bankSetId: linkDialogSetId! },
    { enabled: !!linkDialogSetId }
  );
  const setBookLinksMutation = trpc.questionBankAdmin.setBookLinks.useMutation({
    onSuccess: () => {
      toast.success('✅ 關聯書本已更新');
      refetchBookLinks();
      setLinkDialogSetId(null);
    },
    onError: (err) => toast.error('更新失敗：' + err.message),
  });
  const { data: questions, refetch: refetchQuestions } = trpc.questionBankAdmin.listQuestions.useQuery(
    { bankSetId: selectedSetId!, status: 'all' },
    { enabled: !!selectedSetId }
  );
  const createSet = trpc.questionBankAdmin.createSet.useMutation({
    onSuccess: (data) => {
      toast.success('題庫已建立');
      refetchSets();
      setSelectedSetId(data.id);
      setShowCreateSet(false);
      setNewSetTitle(''); setNewSetSubject(''); setNewSetYear('');
    },
    onError: (err) => toast.error('建立失敗：' + err.message),
  });
  const deleteSet = trpc.questionBankAdmin.deleteSet.useMutation({
    onSuccess: () => { toast.success('題庫已刪除'); refetchSets(); setSelectedSetId(null); },
    onError: (err) => toast.error('刪除失敗：' + err.message),
  });
  const updateSetStatus = trpc.questionBankAdmin.updateSet.useMutation({
    onSuccess: (_, vars) => {
      toast.success(vars.status === 'published' ? '✅ 題庫已發布！學生現在可以練習' : '題庫已設為草稿');
      refetchSets();
    },
    onError: (err) => toast.error('更新失敗：' + err.message),
  });
  const importQuestions = trpc.questionBankAdmin.importLocalQuestions.useMutation({
    onSuccess: (data) => {
      const pagesLabel = (pageFrom || pageTo) ? `P${pageFrom || '?'}-${pageTo || '?'}` : '未指定頁碼';
      setBatchLog(prev => [{ pages: pagesLabel, count: data.imported, time: new Date().toLocaleTimeString() }, ...prev]);
      toast.success(`已將 ${data.imported} 題追加到題庫！`);
      refetchQuestions();
      // 清空 JSON，保留頁碼（下次起始頁自動設為上次結束頁+1）
      setJsonInput('');
      setJsonFile(null);
      setImportPreview(null);
      setPageFrom(pageTo ? String(Number(pageTo) + 1) : '');
      setPageTo('');
    },
    onError: (err) => toast.error('匯入失敗：' + err.message),
  });
  const deleteQuestion = trpc.questionBankAdmin.deleteQuestion.useMutation({
    onSuccess: () => { toast.success('題目已刪除'); refetchQuestions(); },
    onError: (err) => toast.error('刪除失敗：' + err.message),
  });
  const batchRecognize = trpc.questionBankAdmin.batchRecognizeAndSaveByImages.useMutation({
    onSuccess: (data) => {
      const pagesLabel = `P${aiScanFrom}-${aiScanTo}`;
      setBatchLog(prev => [{ pages: pagesLabel, count: data.totalSaved, time: new Date().toLocaleTimeString() }, ...prev]);
      toast.success(`AI 截圖辨識完成！共辨識 ${data.totalSaved} 題`);
      refetchQuestions();
      setAiScanProgress(null);
      setShowAiScanDialog(false);
    },
    onError: (err) => { toast.error('AI 辨識失敗：' + err.message); setAiScanProgress(null); },
  });

  const updateQuestion = trpc.questionBankAdmin.updateQuestion.useMutation({
    onSuccess: () => { toast.success('題目已更新'); refetchQuestions(); setEditingQuestion(null); },
    onError: (err) => toast.error('更新失敗：' + err.message),
  });

  // 開啟編輯時自動填入現有資料
  useEffect(() => {
    if (!editingQuestion) return;
    setEditQuestion(editingQuestion.question || '');
    setEditExplanation(editingQuestion.explanation || '');
    // 支援陣列格式 ["A選項", "B選項"] 和物件格式 {A: '...', B: '...'}
    let optsForEdit: string[] = ['', '', '', ''];
    try {
      const rawOpts = typeof editingQuestion.options === 'string' ? JSON.parse(editingQuestion.options) : editingQuestion.options;
      if (Array.isArray(rawOpts)) {
        optsForEdit = ['', '', '', ''].map((_, i) => rawOpts[i] || '');
      } else if (rawOpts && typeof rawOpts === 'object') {
        optsForEdit = ['A', 'B', 'C', 'D'].map(k => rawOpts[k] || '');
      }
    } catch {}
    setEditOptions(optsForEdit);
    const ansLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    setEditAnswer(editingQuestion.answer || (editingQuestion.correctIndex !== undefined ? ansLetters[editingQuestion.correctIndex] : 'A'));
  }, [editingQuestion?.id]);

  function tryRepairJson(raw: string): { arr: any[]; warning?: string } | null {
    // 嘗試自動修復截斷的 JSON
    let text = raw.trim();
    // 移除尾部不完整的項目（找最後一個完整的 } 之後的內容）
    const lastCompleteObj = text.lastIndexOf('},');
    const lastCompleteObjEnd = text.lastIndexOf('}\n]');
    const lastCompleteObjEnd2 = text.lastIndexOf('}]');
    if (lastCompleteObjEnd >= 0 || lastCompleteObjEnd2 >= 0) {
      // 已經有完整結尾，不需修復
      return null;
    }
    if (lastCompleteObj >= 0) {
      // 截斷了，修復為正確結尾
      const repaired = text.slice(0, lastCompleteObj + 1) + '\n]';
      try {
        const parsed = JSON.parse(repaired);
        const arr = Array.isArray(parsed) ? parsed : parsed.questions || parsed.items || [];
        return { arr, warning: `偵測到 JSON 被截斷！已自動移除不完整的最後一題，成功讀取 ${arr.length} 題。建議小範圍重新拆題以取得完整資料。` };
      } catch {
        return null;
      }
    }
    return null;
  }

  function parseJsonInput(raw: string) {
    try {
      const parsed = JSON.parse(raw);
      const arr = Array.isArray(parsed) ? parsed : parsed.questions || parsed.items || [];
      setImportPreview({ count: arr.length, firstFew: arr.slice(0, 3) });
      return arr;
    } catch {
      // 嘗試自動修復
      const repaired = tryRepairJson(raw);
      if (repaired) {
        setImportPreview({ count: repaired.arr.length, firstFew: repaired.arr.slice(0, 3), truncatedWarning: repaired.warning });
        toast.warning('偵測到 JSON 被截斷，已自動修復');
        return repaired.arr;
      }
      toast.error('JSON 格式錯誤，請確認格式正確');
      return null;
    }
  }

  async function handleFileChange(file: File) {
    setJsonFile(file);
    const text = await file.text();
    setJsonInput(text);
    parseJsonInput(text);
  }

  function handleImport() {
    if (!selectedSetId) return toast.error('請先選擇題庫');
    const arr = parseJsonInput(jsonInput);
    if (!arr) return;
    importQuestions.mutate({ bankSetId: selectedSetId, questions: arr, autoApprove: true });
  }

  const filteredQuestions = (questions || []).filter(q =>
    !questionFilter || q.question.includes(questionFilter)
  ).sort((a, b) => (a.sortOrder ?? a.questionNo ?? 0) - (b.sortOrder ?? b.questionNo ?? 0));

  return (
    <div className="flex flex-col h-full overflow-y-auto p-4 space-y-4">
      {/* 題庫集列表 */}
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-gray-800">📂 題庫集</h3>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" className="text-blue-600 border-blue-300 hover:bg-blue-50"
            onClick={() => { setShowImportSetDialog(true); setImportSetSearch(''); }}>
            <Link2 className="w-4 h-4 mr-1" />引入其他題庫
          </Button>
          <Button size="sm" variant="outline" className="text-emerald-700 border-emerald-300"
            onClick={() => setShowCreateSet(true)}>
            <Plus className="w-4 h-4 mr-1" />建立新題庫
          </Button>
        </div>
      </div>

      {/* 建立新題庫表單 */}
      {showCreateSet && (
        <div className="border border-emerald-200 rounded-lg p-4 bg-emerald-50 space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label className="text-xs text-gray-600 mb-1 block">題庫名稱 *</Label>
              <Input placeholder="例：114年選擇題" value={newSetTitle} onChange={e => setNewSetTitle(e.target.value)} className="h-8 text-sm" />
            </div>
            <div>
              <Label className="text-xs text-gray-600 mb-1 block">科目</Label>
              <Input placeholder="例：中級會計學" value={newSetSubject} onChange={e => setNewSetSubject(e.target.value)} className="h-8 text-sm" />
            </div>
            <div>
              <Label className="text-xs text-gray-600 mb-1 block">年度</Label>
              <Input placeholder="例：114" value={newSetYear} onChange={e => setNewSetYear(e.target.value)} className="h-8 text-sm" />
            </div>
          </div>
          <div className="flex gap-2 justify-end">
            <Button size="sm" variant="outline" onClick={() => setShowCreateSet(false)}>取消</Button>
            <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white"
              disabled={!newSetTitle || createSet.isPending}
              onClick={() => createSet.mutate({ title: newSetTitle, subject: newSetSubject || undefined, examYear: newSetYear ? parseInt(newSetYear) : undefined, bookId })}>
              {createSet.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : '建立'}
            </Button>
          </div>
        </div>
      )}

      {/* 題庫集列表 */}
      {!sets || sets.length === 0 ? (
        <div className="text-center py-8 text-gray-400 text-sm">尚未建立任何題庫，點擊「建立新題庫」開始</div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {sets.map(s => (
            <div key={s.id}
              className={`border rounded-lg p-3 cursor-pointer transition-all ${
                selectedSetId === s.id ? 'border-emerald-400 bg-emerald-50' : 'border-gray-200 hover:border-emerald-300'
              }`}
              onClick={() => setSelectedSetId(s.id)}>
              <div className="flex items-start justify-between">
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-sm text-gray-800 truncate">{s.title}</div>
                  <div className="text-xs text-gray-500 mt-0.5">
                    {s.subject && <span className="mr-2">{s.subject}</span>}
                    {s.examYear && <span className="mr-2">{s.examYear}年</span>}
                    <span className="text-emerald-600">{s.questionCount ?? 0} 題</span>
                  </div>
                  {/* 發布狀態標籤 */}
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <span className={`inline-flex items-center text-xs px-1.5 py-0.5 rounded-full font-medium ${
                      s.status === 'published' ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'
                    }`}>
                      {s.status === 'published' ? '✅ 已發布' : '✏️ 草稿'}
                    </span>
                    <button
                      className={`text-xs px-2 py-0.5 rounded border font-medium transition-colors ${
                        s.status === 'published'
                          ? 'border-gray-300 text-gray-500 hover:bg-gray-50'
                          : 'border-emerald-400 text-emerald-700 hover:bg-emerald-50'
                      }`}
                      onClick={e => {
                        e.stopPropagation();
                        const newStatus = s.status === 'published' ? 'draft' : 'published';
                        if (newStatus === 'draft' && !confirm('確定要取消發布？學生將無法練習此題庫')) return;
                        updateSetStatus.mutate({ id: s.id, status: newStatus });
                      }}
                      disabled={updateSetStatus.isPending}
                    >
                      {s.status === 'published' ? '取消發布' : '發布'}
                    </button>
                    <button
                      className="text-xs px-2 py-0.5 rounded border border-blue-300 text-blue-600 hover:bg-blue-50 font-medium transition-colors flex items-center gap-1"
                      onClick={e => {
                        e.stopPropagation();
                        setLinkDialogSetId(s.id);
                        setLinkSelectedBookIds([]);
                      }}
                    >
                      <Link2 className="w-3 h-3" />關聯書本
                    </button>
                  </div>
                </div>
                <Button size="sm" variant="ghost" className="text-red-400 hover:text-red-600 h-7 w-7 p-0 shrink-0"
                  onClick={e => { e.stopPropagation(); if (confirm('確定刪除此題庫？')) deleteSet.mutate({ id: s.id }); }}>
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 選中題庫的題目管理 */}
      {selectedSetId && (
        <>
          <div className="border-t pt-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold text-gray-800">📝 題目列表</h3>
              <div className="flex gap-2 flex-wrap">
                <Input placeholder="搜尋題目..." value={questionFilter} onChange={e => setQuestionFilter(e.target.value)} className="h-8 text-sm w-36" />
                <Button size="sm" variant="outline" className="text-purple-700 border-purple-300 hover:bg-purple-50"
                  onClick={() => setShowAiScanDialog(true)} disabled={!selectedSetId}>
                  <Sparkles className="w-4 h-4 mr-1" />AI 截圖辨識
                </Button>
                <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white"
                  onClick={() => setShowImportDialog(true)}>
                  <Upload className="w-4 h-4 mr-1" />上傳 JSON
                </Button>
              </div>
            </div>

            {!questions ? (
              <div className="text-center py-4 text-gray-400 text-sm"><Loader2 className="w-4 h-4 animate-spin inline mr-1" />載入中...</div>
            ) : filteredQuestions.length === 0 ? (
              <div className="text-center py-8 text-gray-400 text-sm">尚無題目，點擊「上傳 JSON」匯入</div>
            ) : (
              <QuestionList
                questions={filteredQuestions}
                onDelete={(id) => deleteQuestion.mutate({ id })}
                onBatchDelete={(ids) => ids.forEach(id => deleteQuestion.mutate({ id }))}
                onJumpPage={onJumpPage}
                onEdit={(q) => setEditingQuestion(q)}
              />
            )}
          </div>
        </>
      )}

      {/* 上傳 JSON Dialog */}
      {showImportDialog && (
        <Dialog open onOpenChange={(open) => { if (!open) { setShowImportDialog(false); setImportPreview(null); setJsonInput(''); setJsonFile(null); } }}>
          <DialogContent className="!max-w-none w-[min(900px,96vw)] max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-emerald-700">
                <Upload className="w-5 h-5" />分批匯入選擇題 JSON
              </DialogTitle>
              <DialogDescription>PDF 題目很多時可分批處理，每次指定頁碼範圍。</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">

              {/* ① AI 工具選擇 + Prompt */}
              <PromptSection
                pageFrom={pageFrom} setPageFrom={setPageFrom}
                pageTo={pageTo} setPageTo={setPageTo}
              />

              {/* ③ 上傳檔案 */}
              <div>
                <Label className="text-sm font-medium mb-1.5 block">② 選擇 JSON 檔案</Label>
                <input type="file" accept=".json" className="block w-full text-sm text-gray-600 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-sm file:font-medium file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100 cursor-pointer border border-gray-200 rounded-md p-1"
                  onChange={e => { const f = e.target.files?.[0]; if (f) handleFileChange(f); }} />
              </div>

              {/* ④ 貼上 JSON */}
              <div>
                <Label className="text-sm font-medium mb-1.5 block">③ 貼入 AI 回傳的 JSON</Label>
                <Textarea placeholder='[{"question_number":1,"question":"題目...","options":{"A":"...","B":"...","C":"...","D":"..."},"answer":"A","explanation":"解析","source_page":1}]'
                  value={jsonInput}
                  onChange={e => { setJsonInput(e.target.value); if (e.target.value.length > 10) parseJsonInput(e.target.value); }}
                  className="h-28 text-xs font-mono" />
              </div>

              {/* 預覽 */}
              {importPreview && (
                <div className="space-y-2">
                  {importPreview.truncatedWarning && (
                    <div className="bg-amber-50 border border-amber-300 rounded-lg p-3">
                      <div className="text-sm font-medium text-amber-700 mb-1">⚠️ JSON 被截斷，已自動修復</div>
                      <div className="text-xs text-amber-600">{importPreview.truncatedWarning}</div>
                    </div>
                  )}
                  <div className={`border rounded-lg p-3 ${importPreview.truncatedWarning ? 'bg-amber-50 border-amber-200' : 'bg-emerald-50 border-emerald-200'}`}>
                    <div className={`text-sm font-medium mb-2 ${importPreview.truncatedWarning ? 'text-amber-700' : 'text-emerald-700'}`}>
                      ✅ 解析成功：共 {importPreview.count} 道題目{importPreview.truncatedWarning ? '（已自動移除不完整的最後一題）' : ''}
                    </div>
                    {importPreview.firstFew.map((q, i) => (
                      <div key={i} className="text-xs text-gray-600 mb-1">{i + 1}. {(q.question || q.q || '').slice(0, 60)}...</div>
                    ))}
                  </div>
                </div>
              )}

              {/* 分批記錄 */}
              {batchLog.length > 0 && (
                <div className="rounded-xl border border-green-200 bg-green-50 p-3 space-y-2">
                  <div className="text-sm font-medium text-green-700">✅ 分批匯入記錄</div>
                  {batchLog.map((log, i) => (
                    <div key={i} className="flex items-center justify-between text-xs rounded-md bg-white border border-green-100 px-3 py-1.5">
                      <span className="font-medium text-green-800">{log.pages}</span>
                      <span className="text-gray-500">+{log.count} 題</span>
                      <span className="text-gray-400">{log.time}</span>
                    </div>
                  ))}
                  <div className="text-xs text-gray-500 text-right">本次共追加 {batchLog.reduce((s, l) => s + l.count, 0)} 題</div>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => { setShowImportDialog(false); setImportPreview(null); setJsonInput(''); setJsonFile(null); setBatchLog([]); }}>關閉</Button>
              <Button className="bg-emerald-600 hover:bg-emerald-700 text-white"
                disabled={!jsonInput || !importPreview || importQuestions.isPending}
                onClick={handleImport}>
                {importQuestions.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />匯入中...</> : `✓ 將 ${importPreview?.count ?? 0} 題追加到題庫`}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 編輯題目 Dialog */}
      {editingQuestion && (
        <Dialog open onOpenChange={(open) => { if (!open) setEditingQuestion(null); }}>
          <DialogContent className="!max-w-none w-[min(680px,96vw)] max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-blue-700">
                <Pencil className="w-5 h-5" />編輯題目 #{editingQuestion.questionNo}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div>
                <Label className="text-sm font-medium mb-1.5 block">題目內容</Label>
                <Textarea value={editQuestion} onChange={e => setEditQuestion(e.target.value)} className="h-24 text-sm" placeholder="請輸入題目內容..." />
              </div>
              <div>
                <Label className="text-sm font-medium mb-1.5 block">選項（點左側圓鈕選正確答案）</Label>
                <div className="space-y-2">
                  {['A', 'B', 'C', 'D'].map((label, i) => (
                    <div key={label} className="flex items-center gap-2">
                      <input type="radio" name="editAnswer" checked={editAnswer === label} onChange={() => setEditAnswer(label)} className="w-4 h-4 accent-emerald-500" />
                      <span className={`text-sm font-bold w-5 ${editAnswer === label ? 'text-emerald-600' : 'text-gray-500'}`}>{label}.</span>
                      <Input value={editOptions[i] || ''} onChange={e => setEditOptions(prev => { const n = [...prev]; n[i] = e.target.value; return n; })} placeholder={`選項 ${label} 內容...`} className={`h-8 text-sm flex-1 ${editAnswer === label ? 'border-emerald-300 bg-emerald-50' : ''}`} />
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <Label className="text-sm font-medium mb-1.5 block">💡 解析</Label>
                <Textarea value={editExplanation} onChange={e => setEditExplanation(e.target.value)} className="h-20 text-sm" placeholder="請輸入解析內容..." />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditingQuestion(null)}>取消</Button>
              <Button className="bg-blue-600 hover:bg-blue-700 text-white" disabled={updateQuestion.isPending}
                onClick={() => {
                  const opts: Record<string, string> = {};
                  ['A', 'B', 'C', 'D'].forEach((label, i) => { if (editOptions[i]?.trim()) opts[label] = editOptions[i]; });
                  const correctIndex = ['A', 'B', 'C', 'D'].indexOf(editAnswer);
                  updateQuestion.mutate({ id: editingQuestion.id, question: editQuestion, options: Object.values(opts), correctIndex: correctIndex >= 0 ? correctIndex : 0, explanation: editExplanation || null });
                }}>
                {updateQuestion.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />儲存中...</> : '✓ 儲存變更'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* AI 截圖辨識 Dialog */}
      {showAiScanDialog && (
        <Dialog open onOpenChange={(open) => { if (!open) setShowAiScanDialog(false); }}>
          <DialogContent className="!max-w-none w-[min(600px,96vw)]">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-purple-700">
                <Sparkles className="w-5 h-5" />AI 截圖辨識
              </DialogTitle>
              <DialogDescription>系統自動將 PDF 頁面轉成截圖，送 AI 辨識選擇題，直接存入題庫。不需手動複製 Prompt！</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="bg-purple-50 border border-purple-200 rounded-lg p-4 space-y-3">
                <div className="text-sm font-medium text-purple-800">📄 指定辨識頁碼範圍</div>
                <div className="grid grid-cols-3 gap-3 items-center">
                  <div>
                    <Label className="text-xs text-gray-600 mb-1 block">起始頁</Label>
                    <Input type="number" min={1} placeholder="如：1" value={aiScanFrom} onChange={e => setAiScanFrom(e.target.value)} className="h-9" />
                  </div>
                  <div className="text-center text-gray-400 mt-4">～</div>
                  <div>
                    <Label className="text-xs text-gray-600 mb-1 block">結束頁</Label>
                    <Input type="number" min={1} placeholder="如：30" value={aiScanTo} onChange={e => setAiScanTo(e.target.value)} className="h-9" />
                  </div>
                </div>
                <div className="text-xs text-purple-600">💡 建議每次 10~20 頁，系統逐頁截圖辨識，速度約每頁 5~10 秒</div>
              </div>

              {/* 進度顯示 */}
              {batchRecognize.isPending && (
                <div className="bg-gray-50 border rounded-lg p-4 space-y-2">
                  <div className="flex items-center gap-2 text-sm text-gray-600">
                    <Loader2 className="w-4 h-4 animate-spin text-purple-600" />
                    AI 辨識中，請稍候...
                  </div>
                  <div className="text-xs text-gray-400">每頁約需 5~10 秒，請勿關閉此視窗</div>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowAiScanDialog(false)} disabled={batchRecognize.isPending}>取消</Button>
              <Button
                className="bg-purple-600 hover:bg-purple-700 text-white"
                disabled={!aiScanFrom || !aiScanTo || !selectedSetId || !pdfUrl || batchRecognize.isPending}
                onClick={() => {
                  if (!selectedSetId || !pdfUrl) return;
                  const from = parseInt(aiScanFrom);
                  const to = parseInt(aiScanTo);
                  if (isNaN(from) || isNaN(to) || from > to) return toast.error('頁碼範圍有誤');
                  if (to - from > 30) return toast.error('一次最多辨識 30 頁，請縮小範圍');
                  batchRecognize.mutate({ bankSetId: selectedSetId, bookId, pdfUrl, startPage: from, endPage: to, examName: '', autoApprove: true });
                }}
              >
                {batchRecognize.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />辨識中...</> : <><Sparkles className="w-4 h-4 mr-1" />開始 AI 辨識</>}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 引入其他題庫集 Dialog */}
      {showImportSetDialog && (
        <Dialog open onOpenChange={(open) => { if (!open) setShowImportSetDialog(false); }}>
          <DialogContent className="max-w-xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-blue-700">
                <Link2 className="w-5 h-5" />引入其他題庫集
              </DialogTitle>
              <DialogDescription>
                將其他書本已建立的題庫集關聯到此書本，學生在「我的題庫」 tab 即可看到並練習。
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <Input
                placeholder="搜尋題庫集名稱..."
                value={importSetSearch}
                onChange={e => setImportSetSearch(e.target.value)}
                className="h-9"
              />
              {/* 已關聯的題庫集 */}
              {(sets || []).length > 0 && (
                <div className="text-xs text-muted-foreground mb-1">已關聯的題庫集：{(sets || []).map((s: any) => s.title).join('、')}</div>
              )}
              {/* 可引入的題庫集列表 */}
              <div className="max-h-80 overflow-y-auto space-y-2">
                {(() => {
                  const linkedIds = new Set((sets || []).map((s: any) => s.id));
                  const available = (allSets as any[]).filter((s: any) =>
                    !linkedIds.has(s.id) &&
                    (!importSetSearch || s.title.toLowerCase().includes(importSetSearch.toLowerCase()) ||
                      (s.subject || '').toLowerCase().includes(importSetSearch.toLowerCase()))
                  );
                  if (available.length === 0) return (
                    <p className="text-sm text-muted-foreground text-center py-4">
                      {importSetSearch ? '沒有符合搜尋的題庫集' : '沒有其他可引入的題庫集'}
                    </p>
                  );
                  return available.map((s: any) => (
                    <div key={s.id} className="flex items-center justify-between border rounded-lg px-3 py-2.5 hover:bg-muted/50">
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-gray-800 truncate">{s.title}</div>
                        <div className="text-xs text-gray-500 mt-0.5">
                          {s.subject && <span className="mr-2">{s.subject}</span>}
                          {s.examYear && <span className="mr-2">{s.examYear}年</span>}
                          <span className="text-emerald-600">{s.questionCount ?? 0} 題</span>
                          <span className={`ml-2 px-1.5 py-0.5 rounded-full text-xs ${
                            s.status === 'published' ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'
                          }`}>{s.status === 'published' ? '已發布' : '草稿'}</span>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        className="ml-3 bg-blue-600 hover:bg-blue-700 text-white shrink-0"
                        disabled={importSetToBookMutation.isPending}
                        onClick={() => {
                          importSetToBookMutation.mutate({
                            bankSetId: s.id,
                            bookId: bookId,
                          });
                        }}
                      >引入</Button>
                    </div>
                  ));
                })()}
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowImportSetDialog(false)}>關閉</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 關聯書本 Dialog */}
      {linkDialogSetId && (
        <Dialog open onOpenChange={(open) => { if (!open) setLinkDialogSetId(null); }}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-blue-700">
                <Link2 className="w-5 h-5" />關聯書本設定
              </DialogTitle>
              <DialogDescription>
                設定此題庫集關聯的書本，學生在書本的「我的題庫」頁面可以看到並練習此題庫集。
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-2">
              {/* 目前已關聯的書本 */}
              {(currentBookLinks as any[]).length > 0 && (
                <div className="bg-blue-50 rounded-lg p-3">
                  <div className="text-xs font-medium text-blue-700 mb-2">目前已關聯的書本</div>
                  <div className="space-y-1.5">
                    {(currentBookLinks as any[]).map((link: any) => (
                      <div key={link.linkId} className="flex items-center justify-between bg-white rounded px-3 py-1.5 border border-blue-200">
                        <span className="text-sm text-gray-800">{link.bookTitle || `書本 #${link.bookId}`}</span>
                        <button
                          className="text-xs text-red-500 hover:text-red-700"
                          onClick={() => {
                            const newIds = (currentBookLinks as any[]).filter((l: any) => l.bookId !== link.bookId).map((l: any) => l.bookId);
                            setBookLinksMutation.mutate({ bankSetId: linkDialogSetId, bookIds: newIds });
                          }}
                          disabled={setBookLinksMutation.isPending}
                        >移除</button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {/* 新增關聯書本下拉選單 */}
              {(() => {
                const linkedIds = new Set((currentBookLinks as any[]).map((l: any) => l.bookId));
                const available = (allBooks as any[]).filter((b: any) => !linkedIds.has(b.id));
                if (available.length === 0) return (
                  <p className="text-sm text-muted-foreground text-center py-2">所有書本已全部關聯</p>
                );
                return (
                  <div>
                    <label className="text-xs font-medium text-gray-600 mb-1 block">新增關聯書本</label>
                    <select
                      className="w-full border border-gray-200 rounded-md px-3 py-2 text-sm bg-white"
                      defaultValue=""
                      onChange={e => {
                        const bookId = parseInt(e.target.value);
                        if (!bookId) return;
                        const newIds = [...(currentBookLinks as any[]).map((l: any) => l.bookId), bookId];
                        setBookLinksMutation.mutate({ bankSetId: linkDialogSetId, bookIds: newIds });
                        e.target.value = '';
                      }}
                    >
                      <option value="">— 選擇要新增關聯的書本 —</option>
                      {available.map((b: any) => (
                        <option key={b.id} value={String(b.id)}>{b.title}</option>
                      ))}
                    </select>
                  </div>
                );
              })()}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setLinkDialogSetId(null)}>關閉</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

// ===== 批次上傳對話框 =====
