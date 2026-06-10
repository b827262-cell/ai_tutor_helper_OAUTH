import { useState, useEffect, useRef } from "react";
import { useParams, useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
import { Switch } from "@/components/ui/switch";
import { ArrowLeft, CheckCircle, XCircle, RefreshCw, Loader2, BookOpen, ChevronLeft, ChevronRight, Trash2, X, Maximize2, Link2, Eraser } from "lucide-react";
import RichTextEditor from "@/components/RichTextEditor";
import { toast } from "sonner";

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  pending: { label: "待審核", color: "bg-yellow-100 text-yellow-800 border-yellow-300" },
  approved: { label: "已通過", color: "bg-green-100 text-green-800 border-green-300" },
  rejected: { label: "已拒絕", color: "bg-red-100 text-red-800 border-red-300" },
};

const OPTION_LABELS = ["A", "B", "C", "D"];

export default function AdminExamSourceManager() {
  const params = useParams<{ bookId: string }>();
  const bookId = parseInt(params.bookId || "0");
  const [, navigate] = useLocation();
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "approved" | "rejected">("pending");
  const [examNameFilter, setExamNameFilter] = useState<string>("");
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 15;

  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [parseDialogOpen, setParseDialogOpen] = useState(false);
  const [parsePageStart, setParsePageStart] = useState("");
  const [parsePageEnd, setParsePageEnd] = useState("");
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<any>(null);
  const [editPdfPage, setEditPdfPage] = useState<number>(1);
  const [activeEditField, setActiveEditField] = useState<string | null>(null);
  const insertHtmlRefs = {
    question: useRef<((html: string) => void) | null>(null),
    explanation: useRef<((html: string) => void) | null>(null),
    option0: useRef<((html: string) => void) | null>(null),
    option1: useRef<((html: string) => void) | null>(null),
    option2: useRef<((html: string) => void) | null>(null),
    option3: useRef<((html: string) => void) | null>(null),
  };
  const [parseJobId, setParseJobId] = useState<string | null>(null);
  const [parseProgress, setParseProgress] = useState<string>("");

  // AI 自動關聯章節
  const [autoAssignDialogOpen, setAutoAssignDialogOpen] = useState(false);
  const [autoAssignRunning, setAutoAssignRunning] = useState(false);
  const { data: assignProgress, refetch: refetchAssignProgress } = trpc.examSourceAdmin.getAutoAssignProgress.useQuery(
    { bookId },
    { enabled: !!bookId }
  );
  const autoAssignMutation = trpc.examSourceAdmin.autoAssignChapters.useMutation({
    onSuccess: (res) => {
      toast.success(res.message);
      setAutoAssignRunning(false);
      refetchAssignProgress();
      refetchList();
    },
    onError: (err) => {
      toast.error(`AI 關聯失敗：${err.message}`);
      setAutoAssignRunning(false);
    },
  });
  const handleAutoAssign = () => {
    setAutoAssignRunning(true);
    autoAssignMutation.mutate({ bookId, batchSize: 20 });
  };

  // MD 清洗預覽
  const [showCleanPreview, setShowCleanPreview] = useState(false);
  const [cleanPreviewLimit, setCleanPreviewLimit] = useState(20);
  const { data: cleanPreviewData, isLoading: cleanPreviewLoading, refetch: refetchCleanPreview } = trpc.examSourceAdmin.previewClean.useQuery(
    { bookId, limit: cleanPreviewLimit },
    { enabled: showCleanPreview && !!bookId }
  );
  const applyCleanMutation = trpc.examSourceAdmin.applyClean.useMutation({
    onSuccess: (res) => {
      toast.success(`清洗完成！共更新 ${res.updated} / ${res.total} 題`);
      setShowCleanPreview(false);
      refetchList();
    },
    onError: (err) => toast.error(`清洗失敗：${err.message}`),
  });

  // 書本關聯設定
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [linkSelectedBookIds, setLinkSelectedBookIds] = useState<number[]>([]);
  const [linkDialogInitialized, setLinkDialogInitialized] = useState(false);
  const [activeLinkId, setActiveLinkId] = useState<number | null>(null); // 目前選中的關聯 ID（用於排除設定）
  const [excludeDialogOpen, setExcludeDialogOpen] = useState(false);
  const [excludeSelectedIds, setExcludeSelectedIds] = useState<Set<number>>(new Set());

  // 書本資訊
  const { data: bookData } = trpc.smartBookAdmin.getById.useQuery({ id: bookId }, { enabled: !!bookId });

  // 統計
  const { data: stats, refetch: refetchStats } = trpc.examSourceAdmin.getStats.useQuery({ bookId }, { enabled: !!bookId });

  // 考試類別列表（用於篩選下拉）
  const { data: examNames } = trpc.examSourceAdmin.getExamNames.useQuery({ bookId }, { enabled: !!bookId });

  // 所有書本列表（用於關聯設定）
  const { data: allBooks } = trpc.smartBookAdmin.list.useQuery(undefined, { enabled: linkDialogOpen });

  // 書本關聯設定（不依賴 linkDialogOpen，避免競態條件）
  const { data: bookLinks, refetch: refetchBookLinks } = trpc.examSourceAdmin.getBookLinks.useQuery(
    { sourceBookId: bookId },
    { enabled: !!bookId }
  );

  // 排除題目設定
  const { data: excludedIds, refetch: refetchExcludes } = trpc.examSourceAdmin.getQuestionExcludes.useQuery(
    { linkId: activeLinkId! },
    { enabled: !!activeLinkId && excludeDialogOpen }
  );

  // 排除設定的題目列表（已通過的題目）
  const { data: approvedForExclude } = trpc.examSourceAdmin.listQuestions.useQuery(
    { bookId, status: 'approved', page: 1, pageSize: 999 },
    { enabled: !!bookId && excludeDialogOpen }
  );

  // 設定書本關聯
  const setBookLinksMutation = trpc.examSourceAdmin.setBookLinks.useMutation({
    onSuccess: (result) => {
      toast.success(`關聯已更新（新增 ${result.added}，移除 ${result.removed}）`);
      refetchBookLinks();
    },
    onError: (err) => toast.error(`更新失敗：${err.message}`),
  });

  // 設定排除題目
  const setQuestionExcludesMutation = trpc.examSourceAdmin.setQuestionExcludes.useMutation({
    onSuccess: (result) => {
      toast.success(`已設定排除 ${result.count} 題`);
      setExcludeDialogOpen(false);
    },
    onError: (err) => toast.error(`設定失敗：${err.message}`),
  });

  // 題目列表
  const { data: listData, isLoading, refetch: refetchList } = trpc.examSourceAdmin.listQuestions.useQuery(
    { bookId, status: statusFilter, page, pageSize: PAGE_SIZE, examName: examNameFilter || undefined },
    { enabled: !!bookId }
  );

  // 解析 Markdown（新版 job 模式）
  const startParseJobMutation = trpc.examSourceAdmin.startParseJob.useMutation({
    onSuccess: (data) => {
      setParseJobId(data.jobId);
      setParseProgress('正在準備...');
    },
    onError: (err) => toast.error(`啟動解析失敗：${err.message}`),
  });

  // 輪詢解析進度
  const { data: parseJobStatus, refetch: refetchParseJob } = trpc.examSourceAdmin.getParseJobStatus.useQuery(
    { jobId: parseJobId! },
    { enabled: !!parseJobId, staleTime: 0, refetchInterval: false }
  );

  // 輪詢進度
  useEffect(() => {
    if (!parseJobId) return;
    if (parseJobStatus?.status === 'running') {
      setParseProgress(parseJobStatus.progress || '解析中...');
      const timer = setTimeout(() => refetchParseJob(), 2000);
      return () => clearTimeout(timer);
    }
    if (parseJobStatus?.status === 'done') {
      const r = parseJobStatus.result;
      toast.success(`解析完成：${r?.pagesProcessed ?? 0} 頁，找到 ${r?.totalParsed ?? 0} 題，新增 ${r?.totalInserted ?? 0} 題（重複 ${r?.totalDuplicate ?? 0} 題）`);
      setParseJobId(null);
      setParseProgress('');
      setParseDialogOpen(false);
      refetchList();
      refetchStats();
    }
    if (parseJobStatus?.status === 'error') {
      toast.error(`解析失敗：${parseJobStatus.error}`);
      setParseJobId(null);
      setParseProgress('');
    }
  }, [parseJobStatus, parseJobId]);

  // 舊版 parseMutation（保留相容）
  const parseMutation = { isPending: false };

  // 審核單題
  const reviewMutation = trpc.examSourceAdmin.reviewQuestion.useMutation({
    onSuccess: () => { refetchList(); refetchStats(); },
    onError: (err) => toast.error(`操作失敗：${err.message}`),
  });

  // 批次審核
  const batchReviewMutation = trpc.examSourceAdmin.batchReview.useMutation({
    onSuccess: (result) => {
      toast.success(`批次審核完成：已處理 ${result.count} 題`);
      setSelectedIds(new Set());
      refetchList();
      refetchStats();
    },
    onError: (err) => toast.error(`批次審核失敗：${err.message}`),
  });

  // 更新題目
  const updateMutation = trpc.examSourceAdmin.updateQuestion.useMutation({
    onSuccess: () => {
      toast.success("已更新");
      setEditDialogOpen(false);
      refetchList();
    },
    onError: (err) => toast.error(`更新失敗：${err.message}`),
  });

  // 刪除題目
  const deleteMutation = trpc.examSourceAdmin.deleteQuestion.useMutation({
    onSuccess: () => { refetchList(); refetchStats(); toast.success("已刪除"); },
    onError: (err) => toast.error(`刪除失敗：${err.message}`),
  });

  // 批次刪除
  const batchDeleteMutation = trpc.examSourceAdmin.batchDelete.useMutation({
    onSuccess: (result) => {
      toast.success(`已刪除 ${result.count} 題`);
      setSelectedIds(new Set());
      refetchList();
      refetchStats();
    },
    onError: (err) => toast.error(`批次刪除失敗：${err.message}`),
  });

  const approveAllMutation = trpc.examSourceAdmin.approveAllByFilter.useMutation({
    onSuccess: () => {
      const label = statusFilter === 'all' ? '全部' : statusFilter === 'pending' ? '待審核' : statusFilter === 'approved' ? '已通過' : '已拒絕';
      toast.success(`已通過所有${label}題目`);
      setSelectedIds(new Set());
      refetchList();
      refetchStats();
    },
    onError: (err) => toast.error(`操作失敗：${err.message}`),
  });

  const handleApproveAll = () => {
    const label = statusFilter === 'all' ? '全部' : statusFilter === 'pending' ? '待審核' : statusFilter === 'approved' ? '已通過' : '已拒絕';
    if (!window.confirm(`確定要將所有${label}題目（共 ${total} 題）一口氣審核通過？`)) return;
    approveAllMutation.mutate({ bookId, status: statusFilter });
  };

  const deleteAllMutation = trpc.examSourceAdmin.deleteAllByFilter.useMutation({
    onSuccess: () => {
      const label = statusFilter === 'all' ? '全部' : statusFilter === 'pending' ? '待審核' : statusFilter === 'approved' ? '已通過' : '已拒絕';
      toast.success(`已刪除所有${label}題目`);
      setSelectedIds(new Set());
      refetchList();
      refetchStats();
    },
    onError: (err) => toast.error(`刪除失敗：${err.message}`),
  });

  const handleDeleteAll = () => {
    const label = statusFilter === 'all' ? '全部' : statusFilter === 'pending' ? '待審核' : statusFilter === 'approved' ? '已通過' : '已拒絕';
    if (!window.confirm(`確定要刪除所有${label}題目（共 ${total} 題）？此操作不可還原。`)) return;
    deleteAllMutation.mutate({ bookId, status: statusFilter });
  };

  const questions = listData?.questions ?? [];
  const total = listData?.total ?? 0;
  const totalPages = Math.ceil(total / PAGE_SIZE);

  const toggleSelect = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === questions.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(questions.map(q => q.id)));
    }
  };

  const handleBatchApprove = () => {
    if (selectedIds.size === 0) return;
    batchReviewMutation.mutate({ questionIds: Array.from(selectedIds), status: "approved" });
  };

  const handleBatchReject = () => {
    if (selectedIds.size === 0) return;
    batchReviewMutation.mutate({ questionIds: Array.from(selectedIds), status: "rejected" });
  };

  const handleBatchDelete = () => {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`確定要刪除已選的 ${selectedIds.size} 題？此操作不可還原。`)) return;
    batchDeleteMutation.mutate({ questionIds: Array.from(selectedIds) });
  };

  const openEdit = (q: any) => {
    setEditingQuestion({
      ...q,
      options: Array.isArray(q.options) ? q.options : JSON.parse(q.options || "[]"),
    });
    setEditPdfPage(q.sourcePage || 1);
    setActiveEditField('question');
    setEditDialogOpen(true);
  };

  const handleSaveEdit = () => {
    if (!editingQuestion) return;
    updateMutation.mutate({
      questionId: editingQuestion.id,
      question: editingQuestion.question,
      options: editingQuestion.options,
      correctIndex: editingQuestion.correctIndex,
      explanation: editingQuestion.explanation,
      examName: editingQuestion.examName,
      sourceLabel: editingQuestion.sourceLabel,
    });
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate(`/admin/smart-books/${bookId}`)}
            title="返回書本編輯">
            <ArrowLeft className="w-4 h-4 mr-1" />返回
          </Button>
          <BookOpen className="w-5 h-5 text-amber-600" />
          <div>
            <h1 className="font-semibold text-gray-900">考古題管理</h1>
            {bookData && <p className="text-xs text-gray-500">{bookData.title}</p>}
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-6 space-y-4">
        {/* 統計卡片 */}
        <div className="grid grid-cols-4 gap-3">
          {[
            { label: "待審核", value: stats?.pending ?? 0, color: "text-yellow-600 bg-yellow-50" },
            { label: "已通過", value: stats?.approved ?? 0, color: "text-green-600 bg-green-50" },
            { label: "已拒絕", value: stats?.rejected ?? 0, color: "text-red-600 bg-red-50" },
            { label: "合計", value: stats?.total ?? 0, color: "text-gray-700 bg-gray-50" },
          ].map(item => (
            <div key={item.label} className={`rounded-lg p-3 ${item.color} border`}>
              <div className="text-2xl font-bold">{item.value}</div>
              <div className="text-xs mt-0.5">{item.label}</div>
            </div>
          ))}
        </div>

        {/* 工具列 */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <Select value={statusFilter} onValueChange={(v: any) => { setStatusFilter(v); setPage(1); setSelectedIds(new Set()); }}>
              <SelectTrigger className="w-32 h-8 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部</SelectItem>
                <SelectItem value="pending">待審核</SelectItem>
                <SelectItem value="approved">已通過</SelectItem>
                <SelectItem value="rejected">已拒絕</SelectItem>
              </SelectContent>
            </Select>
            {examNames && examNames.length > 0 && (
              <Select value={examNameFilter || "__all__"} onValueChange={(v) => { setExamNameFilter(v === "__all__" ? "" : v); setPage(1); setSelectedIds(new Set()); }}>
                <SelectTrigger className="w-44 h-8 text-sm">
                  <SelectValue placeholder="全部類別" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">全部類別</SelectItem>
                  {examNames.map((name) => (
                    <SelectItem key={name} value={name}>{name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <span className="text-sm text-gray-500">共 {total} 題</span>
          </div>
          <div className="flex items-center gap-2">
            {selectedIds.size > 0 && (
              <>
                <span className="text-sm text-blue-600">已選 {selectedIds.size} 題</span>
                <Button size="sm" variant="outline" className="h-8 text-green-700 border-green-300 hover:bg-green-50" onClick={handleBatchApprove} disabled={batchReviewMutation.isPending}>
                  <CheckCircle className="w-3.5 h-3.5 mr-1" />批次通過
                </Button>
                <Button size="sm" variant="outline" className="h-8 text-red-700 border-red-300 hover:bg-red-50" onClick={handleBatchReject} disabled={batchReviewMutation.isPending}>
                  <XCircle className="w-3.5 h-3.5 mr-1" />批次拒絕
                </Button>
                <Button size="sm" variant="outline" className="h-8 text-gray-600 border-gray-300 hover:bg-red-50 hover:text-red-700 hover:border-red-300" onClick={handleBatchDelete} disabled={batchDeleteMutation.isPending}>
                  <Trash2 className="w-3.5 h-3.5 mr-1" />批次刪除
                </Button>
              </>
            )}
            <Button size="sm" variant="outline" className="h-8 text-green-700 border-green-300 hover:bg-green-50" onClick={handleApproveAll} disabled={approveAllMutation.isPending || total === 0}>
              <CheckCircle className="w-3.5 h-3.5 mr-1" />全部通過{statusFilter !== 'all' ? `（${statusFilter === 'pending' ? '待審核' : statusFilter === 'approved' ? '已通過' : '已拒絕'}）` : ''}
            </Button>
            <Button size="sm" variant="outline" className="h-8 text-red-700 border-red-300 hover:bg-red-50" onClick={handleDeleteAll} disabled={deleteAllMutation.isPending || total === 0}>
              <Trash2 className="w-3.5 h-3.5 mr-1" />刪除全部{statusFilter !== 'all' ? `（${statusFilter === 'pending' ? '待審核' : statusFilter === 'approved' ? '已通過' : '已拒絕'}）` : ''}
            </Button>
            <Button size="sm" variant="outline" className="h-8 text-blue-700 border-blue-300 hover:bg-blue-50" onClick={() => {
              // 直接用已載入的 bookLinks 初始化（此時 query 已執行，不依賴 dialog open 狀態）
              setLinkSelectedBookIds((bookLinks ?? []).map((l: any) => l.targetBookId));
              setLinkDialogInitialized(true);
              setLinkDialogOpen(true);
            }}>
              <Link2 className="w-3.5 h-3.5 mr-1" />關聯書本設定
            </Button>
            <Button size="sm" variant="outline" className="h-8 text-amber-700 border-amber-300 hover:bg-amber-50" onClick={() => setParseDialogOpen(true)}>
              <RefreshCw className="w-3.5 h-3.5 mr-1" />從 Markdown 解析
            </Button>
            <Button size="sm" variant="outline" className="h-8 text-purple-700 border-purple-300 hover:bg-purple-50" onClick={() => setShowCleanPreview(true)}>
              <Eraser className="w-3.5 h-3.5 mr-1" />預覽清洗
            </Button>
            <Button size="sm" variant="outline" className="h-8 text-teal-700 border-teal-300 hover:bg-teal-50" onClick={() => setAutoAssignDialogOpen(true)}>
              <Link2 className="w-3.5 h-3.5 mr-1" />AI 關聯章節
              {assignProgress && assignProgress.total > 0 && (
                <span className="ml-1 text-xs text-gray-500">({assignProgress.assigned}/{assignProgress.total})</span>
              )}
            </Button>
          </div>
        </div>

        {/* 題目列表 */}
        <div className="bg-white rounded-lg border overflow-hidden">
          {isLoading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
            </div>
          ) : questions.length === 0 ? (
            <div className="text-center py-16 text-gray-400">
              <BookOpen className="w-10 h-10 mx-auto mb-2 opacity-40" />
              <p>尚無考古題</p>
              <p className="text-xs mt-1">點擊「從 Markdown 解析」開始匯入</p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b">
                <tr>
                  <th className="w-10 px-3 py-2 text-left">
                    <Checkbox
                      checked={selectedIds.size === questions.length && questions.length > 0}
                      onCheckedChange={toggleSelectAll}
                    />
                  </th>
                  <th className="px-3 py-2 text-left text-gray-600 font-medium">來源</th>
                  <th className="px-3 py-2 text-left text-gray-600 font-medium">題目</th>
                  <th className="px-3 py-2 text-left text-gray-600 font-medium w-20">狀態</th>
                  <th className="px-3 py-2 text-left text-gray-600 font-medium w-32">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {questions.map((q: any) => {
                  const options = Array.isArray(q.options) ? q.options : JSON.parse(q.options || "[]");
                  const statusInfo = STATUS_LABELS[q.status] ?? STATUS_LABELS.pending;
                  return (
                    <tr key={q.id} className={`hover:bg-gray-50 ${selectedIds.has(q.id) ? "bg-blue-50" : ""}`}>
                      <td className="px-3 py-2">
                        <Checkbox checked={selectedIds.has(q.id)} onCheckedChange={() => toggleSelect(q.id)} />
                      </td>
                      <td className="px-3 py-2 text-xs text-gray-500 whitespace-nowrap">
                        <div>{q.sourceLabel || q.examName}</div>
                        <div className="text-gray-400">第 {q.sourcePage} 頁</div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-medium text-gray-800 line-clamp-2 prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: q.question || '' }} />
                        <div className="mt-1 flex flex-wrap gap-1">
                          {options.map((opt: string, idx: number) => (
                            <span key={idx} className={`text-xs px-1.5 py-0.5 rounded ${idx === q.correctIndex ? "bg-green-100 text-green-700 font-medium" : "bg-gray-100 text-gray-600"}`}>
                              ({OPTION_LABELS[idx]}) <span dangerouslySetInnerHTML={{ __html: opt || '' }} />
                            </span>
                          ))}
                        </div>
                        {q.explanation && (
                          <div className="mt-1 text-xs text-gray-500 line-clamp-1">解析：<span dangerouslySetInnerHTML={{ __html: q.explanation || '' }} /></div>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <span className={`text-xs px-2 py-0.5 rounded border ${statusInfo.color}`}>{statusInfo.label}</span>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1">
                          {q.status !== "approved" && (
                            <button
                              className="text-green-600 hover:text-green-700 p-1 rounded hover:bg-green-50"
                              onClick={() => reviewMutation.mutate({ questionId: q.id, status: "approved" })}
                              title="通過"
                            >
                              <CheckCircle className="w-4 h-4" />
                            </button>
                          )}
                          {q.status !== "rejected" && (
                            <button
                              className="text-red-500 hover:text-red-600 p-1 rounded hover:bg-red-50"
                              onClick={() => reviewMutation.mutate({ questionId: q.id, status: "rejected" })}
                              title="拒絕"
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            className="text-blue-500 hover:text-blue-600 p-1 rounded hover:bg-blue-50 text-xs"
                            onClick={() => openEdit(q)}
                            title="編輯"
                          >
                            編輯
                          </button>
                          <button
                            className="text-gray-400 hover:text-red-500 p-1 rounded hover:bg-red-50 text-xs"
                            onClick={() => { if (confirm("確定刪除此題？")) deleteMutation.mutate({ questionId: q.id }); }}
                            title="刪除"
                          >
                            刪除
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* 分頁 */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-sm text-gray-600">{page} / {totalPages}</span>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        )}
      </div>

      {/* 關聯書本設定 Dialog */}
      <Dialog open={linkDialogOpen} onOpenChange={(open) => {
        setLinkDialogOpen(open);
        if (!open) {
          setLinkSelectedBookIds([]);
          setLinkDialogInitialized(false);
        }
      }}>
        <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Link2 className="w-4 h-4 text-blue-600" />
              關聯書本設定
            </DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto space-y-4 py-2">
            <p className="text-sm text-gray-600">
              選擇要關聯的教科書，這本考古題書的所有已審核題目將會顯示在這些書本的「考古題練習」中。
            </p>
            {/* 已關聯書本列表 */}
            {(bookLinks ?? []).length > 0 && (
              <div className="bg-blue-50 rounded-lg p-3">
                <div className="text-xs font-medium text-blue-700 mb-2">目前已關聯的書本</div>
                <div className="space-y-2">
                  {(bookLinks ?? []).map((link: any) => {
                    const book = (allBooks ?? []).find((b: any) => b.id === link.targetBookId);
                    return (
                      <div key={link.id} className="flex items-center justify-between bg-white rounded px-3 py-2 border border-blue-200">
                        <div className="flex items-center gap-2">
                          <BookOpen className="w-3.5 h-3.5 text-blue-500" />
                          <span className="text-sm">{book?.title ?? `書本 #${link.targetBookId}`}</span>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs text-blue-600 hover:text-blue-800"
                          onClick={() => {
                            setActiveLinkId(link.id);
                            setExcludeSelectedIds(new Set());
                            setExcludeDialogOpen(true);
                          }}
                        >
                          設定排除題目
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            {/* 選擇書本 */}
            <div>
              <div className="text-xs font-medium text-gray-500 mb-2">選擇要關聯的書本（可多選）</div>
              {!allBooks ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
                </div>
              ) : (
                <div className="space-y-1 max-h-80 overflow-y-auto border rounded-lg p-2">
                  {(allBooks ?? []).filter((b: any) => b.id !== bookId).map((b: any) => (
                    <label key={b.id} className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-gray-50 cursor-pointer">
                      <Checkbox
                        checked={linkSelectedBookIds.includes(b.id)}
                        onCheckedChange={(checked) => {
                          setLinkSelectedBookIds(prev =>
                            checked ? [...prev, b.id] : prev.filter(id => id !== b.id)
                          );
                        }}
                      />
                      <span className="text-sm">{b.title}</span>
                      {(bookLinks ?? []).some((l: any) => l.targetBookId === b.id) && (
                        <span className="text-xs text-blue-500 ml-1">✓ 已關聯</span>
                      )}
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLinkDialogOpen(false)}>取消</Button>
            <Button
              onClick={() => setBookLinksMutation.mutate({ sourceBookId: bookId, targetBookIds: linkSelectedBookIds })}
              disabled={setBookLinksMutation.isPending}
              className="bg-blue-600 hover:bg-blue-700 text-white"
            >
              {setBookLinksMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
              儲存關聯設定
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 排除題目設定 Dialog */}
      <Dialog open={excludeDialogOpen} onOpenChange={setExcludeDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>設定排除題目</DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto space-y-3 py-2">
            <p className="text-sm text-gray-600">
              勾選不要展示給學生的題目（被勾選的題目將被排除）。
            </p>
            {/* 從 API 取得排除列表後初始化 */}
            {excludedIds !== undefined && excludeSelectedIds.size === 0 && excludedIds.length > 0 && (
              <div className="text-xs text-gray-400">已排除 {excludedIds.length} 題，將自動勾選</div>
            )}
            {!approvedForExclude ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
              </div>
            ) : approvedForExclude.questions.length === 0 ? (
              <div className="text-center py-8 text-gray-400 text-sm">尚無已審核通過的題目</div>
            ) : (
              <div className="space-y-1 max-h-96 overflow-y-auto border rounded-lg p-2">
                <div className="flex items-center gap-2 px-2 py-1 border-b mb-1">
                  <Checkbox
                    checked={excludeSelectedIds.size === approvedForExclude.questions.length}
                    onCheckedChange={(checked) => {
                      if (checked) {
                        setExcludeSelectedIds(new Set(approvedForExclude.questions.map((q: any) => q.id)));
                      } else {
                        setExcludeSelectedIds(new Set());
                      }
                    }}
                  />
                  <span className="text-xs text-gray-500">全選 / 全不選</span>
                  <span className="text-xs text-gray-400 ml-auto">已勾選 {excludeSelectedIds.size} / {approvedForExclude.questions.length} 題</span>
                </div>
                {approvedForExclude.questions.map((q: any) => {
                  const opts = Array.isArray(q.options) ? q.options : JSON.parse(q.options || '[]');
                  return (
                    <label key={q.id} className={`flex items-start gap-2 px-2 py-2 rounded hover:bg-gray-50 cursor-pointer ${excludeSelectedIds.has(q.id) ? 'bg-red-50' : ''}`}>
                      <Checkbox
                        checked={excludeSelectedIds.has(q.id)}
                        onCheckedChange={(checked) => {
                          setExcludeSelectedIds(prev => {
                            const next = new Set(prev);
                            if (checked) next.add(q.id); else next.delete(q.id);
                            return next;
                          });
                        }}
                        className="mt-0.5"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs text-gray-400">{q.sourceLabel || q.examName}</div>
                        <div className="text-sm text-gray-800 line-clamp-2 prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: q.question || '' }} />
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setExcludeDialogOpen(false)}>取消</Button>
            <Button
              onClick={() => {
                if (!activeLinkId) return;
                setQuestionExcludesMutation.mutate({
                  linkId: activeLinkId,
                  excludedQuestionIds: Array.from(excludeSelectedIds),
                });
              }}
              disabled={setQuestionExcludesMutation.isPending}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {setQuestionExcludesMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
              儲存排除設定
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 解析 Dialog */}
      <Dialog open={parseDialogOpen} onOpenChange={setParseDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>從 Markdown 解析考古題</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-sm text-gray-600">AI 將自動從書本的 Markdown 頁面中找出所有選擇題，解析後進入「待審核」狀態。</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">起始頁（選填）</label>
                <Input
                  type="number"
                  placeholder="例如：3"
                  value={parsePageStart}
                  onChange={e => setParsePageStart(e.target.value)}
                  className="h-8 text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">結束頁（選填）</label>
                <Input
                  type="number"
                  placeholder="例如：50"
                  value={parsePageEnd}
                  onChange={e => setParsePageEnd(e.target.value)}
                  className="h-8 text-sm"
                />
              </div>
            </div>
            <p className="text-xs text-gray-400">不填頁碼則解析全書所有頁面（可能需要較長時間）</p>
            {/* 進度顯示 */}
            {parseJobId && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center gap-2 text-sm text-amber-700">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{parseProgress || '解析中...'}</span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div className="bg-amber-500 h-2 rounded-full transition-all duration-500" style={{ width: (() => {
                    const m = parseProgress.match(/(\d+)\s*\/\s*(\d+)/);
                    if (!m) return parseProgress.includes('完成') ? '100%' : '5%';
                    return `${Math.round(parseInt(m[1]) / parseInt(m[2]) * 100)}%`;
                  })() }} />
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setParseDialogOpen(false); setParseJobId(null); setParseProgress(''); }} disabled={!!parseJobId}>取消</Button>
            <Button
              onClick={() => startParseJobMutation.mutate({
                bookId,
                pageStart: parsePageStart ? parseInt(parsePageStart) : undefined,
                pageEnd: parsePageEnd ? parseInt(parsePageEnd) : undefined,
              })}
              disabled={!!parseJobId || startParseJobMutation.isPending}
              className="bg-amber-600 hover:bg-amber-700 text-white"
            >
              {(parseJobId || startParseJobMutation.isPending) ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />解析中...</> : "開始解析"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
                      <div className="bg-gray-100 px-3 py-1 text-xs text-gray-600 font-medium flex items-center gap-2">
                        <span>#{idx + 1} {item.examName} 第 {item.questionNo} 題</span>
                        {item.hasChanges ? (
                          <span className="text-purple-600 font-semibold">★ 有 MD 格式需清洗</span>
                        ) : (
                          <span className="text-gray-400">✔ 已是純文字</span>
                        )}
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
                          {item.original.explanation && (
                            <>
                              <div className="text-xs text-gray-700 mt-2 mb-1 font-medium">解析：</div>
                              <pre className="text-xs bg-red-50 p-1 rounded whitespace-pre-wrap break-words font-mono">{item.original.explanation}</pre>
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
                          {item.cleaned.explanation && (
                            <>
                              <div className="text-xs text-gray-700 mt-2 mb-1 font-medium">解析：</div>
                              <pre className="text-xs bg-green-50 p-1 rounded whitespace-pre-wrap break-words font-mono">{item.cleaned.explanation}</pre>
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

      {/* 編輯 Dialog - 全屏分割畫面 */}
      {editingQuestion && editDialogOpen && (
        <div className="fixed inset-0 z-50 bg-white flex flex-col">
          {/* 頂部工具列 */}
          <div className="flex items-center justify-between px-4 py-2 bg-gray-800 text-white shrink-0">
            <div className="flex items-center gap-3">
              <BookOpen className="w-4 h-4 text-amber-400" />
              <span className="font-medium text-sm">編輯考古題</span>
              <span className="text-xs text-gray-400">來源：{editingQuestion.sourceLabel || '未知'}</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 text-xs text-gray-300">
                <span>PDF 頁碼：</span>
                <input
                  type="number"
                  value={editPdfPage}
                  onChange={e => setEditPdfPage(Number(e.target.value))}
                  className="w-14 text-center bg-gray-700 text-white rounded px-1 py-0.5 text-xs"
                  min={1}
                />
              </div>
              <Button size="sm" variant="outline" onClick={() => setEditDialogOpen(false)} className="text-gray-300 border-gray-600 hover:bg-gray-700 h-7 text-xs">
                <X className="w-3 h-3 mr-1" />關閉
              </Button>
              <Button size="sm" onClick={handleSaveEdit} disabled={updateMutation.isPending} className="bg-amber-500 hover:bg-amber-600 text-white h-7 text-xs">
                {updateMutation.isPending ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : null}
                儲存
              </Button>
            </div>
          </div>

          {/* 主體：左PDF右編輯 */}
          <div className="flex flex-1 overflow-hidden">
            {/* 左側：PDF 預覽 */}
            <div className="w-1/2 border-r border-gray-200 flex flex-col bg-gray-100">
              <div className="flex items-center gap-2 px-3 py-1.5 bg-gray-50 border-b text-xs text-gray-500 shrink-0">
                <span>📄 PDF 預覽</span>
                <span className="text-gray-400">（對照原始題目）</span>
              </div>
              {bookData?.book?.pdfUrl ? (
                <iframe
                  key={editPdfPage}
                  src={`${bookData.book.pdfUrl}#page=${editPdfPage}`}
                  className="flex-1 w-full"
                  title="PDF預覽"
                />
              ) : (
                <div className="flex-1 flex items-center justify-center text-gray-400 text-sm">
                  <div className="text-center">
                    <BookOpen className="w-10 h-10 mx-auto mb-2 opacity-30" />
                    <p>此書本無 PDF 來源</p>
                  </div>
                </div>
              )}
            </div>

            {/* 右側：編輯表單 */}
            <div className="w-1/2 flex flex-col">
              <div className="p-4 space-y-4 overflow-y-auto flex-1">
                {/* 來源標籤 */}
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1 block">來源標籤</label>
                  <Input
                    value={editingQuestion.sourceLabel || ""}
                    onChange={e => setEditingQuestion((q: any) => ({ ...q, sourceLabel: e.target.value }))}
                    className="h-8 text-sm"
                    placeholder="例：114年初等考試 第33題 第13頁"
                  />
                </div>

                {/* 題幹 */}
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1 block">📝 題幹</label>
                  <RichTextEditor
                    content={editingQuestion.question || ""}
                    onChange={html => setEditingQuestion((q: any) => ({ ...q, question: html }))}
                    onFocus={() => setActiveEditField('question')}
                    insertHtmlRef={insertHtmlRefs.question}
                    placeholder="輸入題目內容（支援粗體、圖片、數學公式）..."
                    className="min-h-[100px]"
                  />
                </div>

                {/* 選項 */}
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1 block">
                    選項（正確答案：<span className="text-green-600 font-bold">{OPTION_LABELS[editingQuestion.correctIndex]}</span>）
                  </label>
                  <div className="space-y-2">
                    {editingQuestion.options.map((opt: string, idx: number) => (
                      <div key={idx} className="flex items-start gap-2">
                        <div className="flex flex-col items-center gap-1 pt-1 shrink-0">
                          <span className={`text-xs font-bold w-6 text-center ${idx === editingQuestion.correctIndex ? "text-green-600" : "text-gray-400"}`}>
                            {OPTION_LABELS[idx]}
                          </span>
                          <button
                            className={`text-xs px-1.5 py-0.5 rounded border whitespace-nowrap ${
                              idx === editingQuestion.correctIndex
                                ? "bg-green-100 text-green-700 border-green-300"
                                : "text-gray-400 border-gray-200 hover:bg-gray-50"
                            }`}
                            onClick={() => setEditingQuestion((q: any) => ({ ...q, correctIndex: idx }))}
                          >
                            {idx === editingQuestion.correctIndex ? "✓" : "設正確"}
                          </button>
                        </div>
                        <div className="flex-1">
                          <RichTextEditor
                            content={opt || ""}
                            onChange={html => setEditingQuestion((q: any) => {
                              const newOpts = [...q.options];
                              newOpts[idx] = html;
                              return { ...q, options: newOpts };
                            })}
                            onFocus={() => setActiveEditField(`option${idx}`)}
                            insertHtmlRef={insertHtmlRefs[`option${idx}` as keyof typeof insertHtmlRefs]}
                            placeholder={`選項 ${OPTION_LABELS[idx]}...`}
                            className="min-h-[50px]"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 解析 */}
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1 block">💡 解析</label>
                  <RichTextEditor
                    content={editingQuestion.explanation || ""}
                    onChange={html => setEditingQuestion((q: any) => ({ ...q, explanation: html }))}
                    onFocus={() => setActiveEditField('explanation')}
                    insertHtmlRef={insertHtmlRefs.explanation}
                    placeholder="輸入解析內容（支援粗體、圖片、數學公式）..."
                    className="min-h-[100px]"
                  />
                </div>

                {/* 底部操作 */}
                <div className="flex justify-end gap-2 pt-2 border-t">
                  <Button variant="outline" onClick={() => setEditDialogOpen(false)}>取消</Button>
                  <Button onClick={handleSaveEdit} disabled={updateMutation.isPending} className="bg-amber-500 hover:bg-amber-600 text-white">
                    {updateMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                    儲存
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* AI 關聯章節 Dialog */}
      <Dialog open={autoAssignDialogOpen} onOpenChange={setAutoAssignDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>AI 自動關聯章節</DialogTitle>
            <DialogDescription>
              系統會自動分析考古題內容，將每道題目分配到最適合的書本章節。
            </DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-3">
            {assignProgress && (
              <div className="bg-gray-50 rounded-lg p-3 text-sm">
                <div className="flex justify-between items-center">
                  <span className="text-gray-600">目前進度</span>
                  <span className="font-medium">{assignProgress.assigned} / {assignProgress.total} 道已關聯</span>
                </div>
                {assignProgress.total > 0 && (
                  <div className="mt-2 bg-gray-200 rounded-full h-2">
                    <div
                      className="bg-teal-500 h-2 rounded-full transition-all"
                      style={{ width: `${Math.round(assignProgress.assigned / assignProgress.total * 100)}%` }}
                    />
                  </div>
                )}
                {assignProgress.assigned < assignProgress.total && (
                  <p className="mt-2 text-amber-600 text-xs">尚有 {assignProgress.total - assignProgress.assigned} 道考古題未關聯章節</p>
                )}
                {assignProgress.assigned === assignProgress.total && assignProgress.total > 0 && (
                  <p className="mt-2 text-green-600 text-xs">✓ 所有考古題已關聯章節</p>
                )}
              </div>
            )}
            <div className="text-sm text-gray-500 bg-blue-50 rounded-lg p-3">
              <p className="font-medium text-blue-700 mb-1">說明</p>
              <ul className="space-y-1 list-disc list-inside">
                <li>每批處理 20 道考古題，依章節數量最多處理 500 道</li>
                <li>AI 根據題目內容自動判斷對應章節</li>
                <li>已關聯章節的考古題不會重複處理</li>
                <li>完成後即可執行「全書一鍵出題」</li>
              </ul>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAutoAssignDialogOpen(false)} disabled={autoAssignRunning}>取消</Button>
            <Button
              onClick={handleAutoAssign}
              disabled={autoAssignRunning || (assignProgress?.assigned === assignProgress?.total && (assignProgress?.total ?? 0) > 0)}
              className="bg-teal-600 hover:bg-teal-700 text-white"
            >
              {autoAssignRunning ? (
                <><Loader2 className="w-4 h-4 mr-2 animate-spin" />AI 關聯中...</>
              ) : (
                <><Link2 className="w-4 h-4 mr-2" />AI 自動關聯章節</>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
