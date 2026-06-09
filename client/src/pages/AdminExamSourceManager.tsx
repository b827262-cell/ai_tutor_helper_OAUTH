import { useState, useEffect } from "react";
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
} from "@/components/ui/dialog";
import { ArrowLeft, CheckCircle, XCircle, RefreshCw, Loader2, BookOpen, ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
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
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 15;

  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [parseDialogOpen, setParseDialogOpen] = useState(false);
  const [parsePageStart, setParsePageStart] = useState("");
  const [parsePageEnd, setParsePageEnd] = useState("");
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<any>(null);
  const [parseJobId, setParseJobId] = useState<string | null>(null);
  const [parseProgress, setParseProgress] = useState<string>("");

  // 書本資訊
  const { data: bookData } = trpc.smartBookAdmin.getById.useQuery({ id: bookId }, { enabled: !!bookId });

  // 統計
  const { data: stats, refetch: refetchStats } = trpc.examSourceAdmin.getStats.useQuery({ bookId }, { enabled: !!bookId });

  // 題目列表
  const { data: listData, isLoading, refetch: refetchList } = trpc.examSourceAdmin.listQuestions.useQuery(
    { bookId, status: statusFilter, page, pageSize: PAGE_SIZE },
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
          <Button variant="ghost" size="sm" onClick={() => window.history.back()}>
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
          <div className="flex items-center gap-2">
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
            <Button size="sm" variant="outline" className="h-8 text-amber-700 border-amber-300 hover:bg-amber-50" onClick={() => setParseDialogOpen(true)}>
              <RefreshCw className="w-3.5 h-3.5 mr-1" />從 Markdown 解析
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
                        <div className="font-medium text-gray-800 line-clamp-2">{q.question}</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {options.map((opt: string, idx: number) => (
                            <span key={idx} className={`text-xs px-1.5 py-0.5 rounded ${idx === q.correctIndex ? "bg-green-100 text-green-700 font-medium" : "bg-gray-100 text-gray-600"}`}>
                              ({OPTION_LABELS[idx]}) {opt}
                            </span>
                          ))}
                        </div>
                        {q.explanation && (
                          <div className="mt-1 text-xs text-gray-500 line-clamp-1">解析：{q.explanation}</div>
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

      {/* 編輯 Dialog */}
      {editingQuestion && (
        <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
          <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>編輯考古題</DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">來源標籤</label>
                <Input
                  value={editingQuestion.sourceLabel || ""}
                  onChange={e => setEditingQuestion((q: any) => ({ ...q, sourceLabel: e.target.value }))}
                  className="h-8 text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">題幹</label>
                <Textarea
                  value={editingQuestion.question || ""}
                  onChange={e => setEditingQuestion((q: any) => ({ ...q, question: e.target.value }))}
                  rows={3}
                  className="text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">選項（正確答案：{OPTION_LABELS[editingQuestion.correctIndex]}）</label>
                <div className="space-y-2">
                  {editingQuestion.options.map((opt: string, idx: number) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className={`text-xs font-medium w-6 ${idx === editingQuestion.correctIndex ? "text-green-600" : "text-gray-500"}`}>
                        ({OPTION_LABELS[idx]})
                      </span>
                      <Input
                        value={opt}
                        onChange={e => setEditingQuestion((q: any) => {
                          const newOpts = [...q.options];
                          newOpts[idx] = e.target.value;
                          return { ...q, options: newOpts };
                        })}
                        className="h-8 text-sm flex-1"
                      />
                      <button
                        className={`text-xs px-2 py-1 rounded border ${idx === editingQuestion.correctIndex ? "bg-green-100 text-green-700 border-green-300" : "text-gray-400 border-gray-200 hover:bg-gray-50"}`}
                        onClick={() => setEditingQuestion((q: any) => ({ ...q, correctIndex: idx }))}
                      >
                        {idx === editingQuestion.correctIndex ? "✓ 正確" : "設為正確"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">解析</label>
                <Textarea
                  value={editingQuestion.explanation || ""}
                  onChange={e => setEditingQuestion((q: any) => ({ ...q, explanation: e.target.value }))}
                  rows={3}
                  className="text-sm"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditDialogOpen(false)}>取消</Button>
              <Button onClick={handleSaveEdit} disabled={updateMutation.isPending}>
                {updateMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                儲存
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
