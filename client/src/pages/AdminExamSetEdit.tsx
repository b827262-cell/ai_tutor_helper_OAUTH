import React, { useState } from "react";
import { useLocation, useParams } from "wouter";
import { ArrowLeft, CheckCheck, Globe, Trash2, Pencil, Check, X, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export default function AdminExamSetEdit() {
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const params = useParams<{ setId: string }>();
  const setId = Number(params.setId);

  const utils = trpc.useUtils();

  const { data: setInfo, isLoading: setLoading } = trpc.questionBankAdmin.getSet.useQuery({ id: setId });
  const { data: questions = [], isLoading: qLoading } = trpc.questionBankAdmin.listQuestions.useQuery(
    { bankSetId: setId, status: "all" },
    { enabled: !!setId }
  );

  const updateSetMutation = trpc.questionBankAdmin.updateSet.useMutation({
    onSuccess: () => utils.questionBankAdmin.getSet.invalidate({ id: setId }),
    onError: (e) => toast.error(`操作失敗：${e.message}`),
  });

  const batchReviewMutation = trpc.questionBankAdmin.batchReview.useMutation({
    onSuccess: (r) => {
      toast.success(`已審核通過 ${r.updated} 題`);
      utils.questionBankAdmin.listQuestions.invalidate({ bankSetId: setId });
    },
    onError: (e) => toast.error(`審核失敗：${e.message}`),
  });

  const updateQuestionMutation = trpc.questionBankAdmin.updateQuestion.useMutation({
    onSuccess: () => {
      utils.questionBankAdmin.listQuestions.invalidate({ bankSetId: setId });
      setEditingId(null);
    },
    onError: (e) => toast.error(`更新失敗：${e.message}`),
  });

  const deleteQuestionMutation = trpc.questionBankAdmin.deleteQuestion.useMutation({
    onSuccess: () => {
      toast.success("題目已刪除");
      utils.questionBankAdmin.listQuestions.invalidate({ bankSetId: setId });
    },
    onError: (e) => toast.error(`刪除失敗：${e.message}`),
  });

  // 編輯狀態
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editAnswer, setEditAnswer] = useState("");
  // inline 編輯題庫集基本資訊
  const [editingSetInfo, setEditingSetInfo] = useState(false);
  const [setInfoForm, setSetInfoForm] = useState({ title: '', subject: '', examYear: '', examName: '' });

  const handleApproveAll = () => {
    const pendingIds = (questions as any[]).filter((q: any) => q.status === "pending").map((q: any) => q.id);
    if (pendingIds.length === 0) { toast.info("沒有待審題目"); return; }
    batchReviewMutation.mutate({ ids: pendingIds, status: "approved" });
  };

  const handlePublishToggle = () => {
    const newStatus = setInfo?.status === "published" ? "draft" : "published";
    updateSetMutation.mutate({ id: setId, status: newStatus });
    toast.success(newStatus === "published" ? "已發布！學生可在考古題庫看到此題庫" : "已取消發布");
  };

  const handleEditStart = (q: any) => {
    setEditingId(q.id);
    // 找出目前答案 index 對應的字母
    const opts = Array.isArray(q.options) ? q.options : [];
    const letters = ["A", "B", "C", "D", "E", "F", "G", "H"];
    setEditAnswer(letters[q.correctIndex] ?? "A");
  };

  const handleEditSave = (q: any) => {
    const letters = ["A", "B", "C", "D", "E", "F", "G", "H"];
    const correctIndex = letters.indexOf(editAnswer);
    updateQuestionMutation.mutate({ id: q.id, correctIndex: correctIndex >= 0 ? correctIndex : 0 });
  };

  const handleDelete = (q: any) => {
    if (!confirm(`確定要刪除第 ${q.sortOrder ?? q.id} 題嗎？`)) return;
    deleteQuestionMutation.mutate({ id: q.id });
  };

  const handleSetInfoEditStart = () => {
    setSetInfoForm({
      title: setInfo?.title || '',
      subject: setInfo?.subject || '',
      examYear: setInfo?.examYear ? String(setInfo.examYear) : '',
      examName: setInfo?.examName || '',
    });
    setEditingSetInfo(true);
  };
  const handleSetInfoSave = () => {
    const year = setInfoForm.examYear ? Number(setInfoForm.examYear) : undefined;
    updateSetMutation.mutate({
      id: setId,
      title: setInfoForm.title || undefined,
      subject: setInfoForm.subject || undefined,
      examYear: year,
      examName: setInfoForm.examName || undefined,
    }, {
      onSuccess: () => { toast.success('題庫資訊已更新'); setEditingSetInfo(false); },
    });
  };

  if (!user || user.role !== "admin") {
    return <div className="flex items-center justify-center min-h-screen text-muted-foreground">沒有權限</div>;
  }

  if (setLoading) {
    return <div className="flex items-center justify-center min-h-screen"><Loader2 className="w-6 h-6 animate-spin" /></div>;
  }

  if (!setInfo) {
    return <div className="flex items-center justify-center min-h-screen text-muted-foreground">找不到題庫集</div>;
  }

  const isPublished = setInfo.status === "published";
  const pendingCount = (questions as any[]).filter((q: any) => q.status === "pending").length;
  const approvedCount = (questions as any[]).filter((q: any) => q.status === "approved").length;
  const letters = ["A", "B", "C", "D", "E", "F", "G", "H"];

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      {/* 頁面標題 */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={() => navigate("/admin/question-bank-import")}>
          <ArrowLeft className="w-4 h-4 mr-2" />
          返回考古題庫管理
        </Button>
      </div>

      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex-1 min-w-0">
          {editingSetInfo ? (
            <div className="space-y-2 bg-muted/40 rounded-xl p-4 border">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">標題</label>
                  <Input value={setInfoForm.title} onChange={e => setSetInfoForm(f => ({ ...f, title: e.target.value }))} placeholder="如：114年地方政府特考三等-法制" className="h-8 text-sm" />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">科目</label>
                  <Input value={setInfoForm.subject} onChange={e => setSetInfoForm(f => ({ ...f, subject: e.target.value }))} placeholder="如：民法、行政法" className="h-8 text-sm" />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">年度</label>
                  <Input type="number" value={setInfoForm.examYear} onChange={e => setSetInfoForm(f => ({ ...f, examYear: e.target.value }))} placeholder="如：114" className="h-8 text-sm" />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">考試名稱</label>
                  <Input value={setInfoForm.examName} onChange={e => setSetInfoForm(f => ({ ...f, examName: e.target.value }))} placeholder="如：地方政府特考三等" className="h-8 text-sm" />
                </div>
              </div>
              <div className="flex gap-2 pt-1">
                <Button size="sm" onClick={handleSetInfoSave} disabled={updateSetMutation.isPending} className="h-7 text-xs">
                  <Check className="w-3 h-3 mr-1" /> 儲存
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditingSetInfo(false)} className="h-7 text-xs">
                  <X className="w-3 h-3 mr-1" /> 取消
                </Button>
              </div>
            </div>
          ) : (
            <div className="group flex items-start gap-2">
              <div>
                <h1 className="text-2xl font-bold">{setInfo.title}</h1>
                <div className="flex items-center gap-2 mt-1 flex-wrap text-sm text-muted-foreground">
                  {setInfo.subject && <span>📌 {setInfo.subject}</span>}
                  {setInfo.examYear && <span>📅 {setInfo.examYear} 年</span>}
                  {setInfo.examName && <span>📝 {setInfo.examName}</span>}
                  <span>共 {questions.length} 題</span>
                  {isPublished ? (
                    <Badge className="bg-green-600 text-white">已發布</Badge>
                  ) : (
                    <Badge variant="secondary">草稿</Badge>
                  )}
                </div>
              </div>
              <Button size="icon" variant="ghost" className="h-7 w-7 mt-1 opacity-0 group-hover:opacity-100 transition-opacity" onClick={handleSetInfoEditStart} title="編輯題庫資訊">
                <Pencil className="w-3.5 h-3.5" />
              </Button>
            </div>
          )}
        </div>

        {/* 操作按鈕 */}
        <div className="flex items-center gap-2 flex-wrap">
          {pendingCount > 0 && (
            <Button
              variant="outline"
              className="border-amber-400 text-amber-700 hover:bg-amber-50"
              onClick={handleApproveAll}
              disabled={batchReviewMutation.isPending}
            >
              <CheckCheck className="w-4 h-4 mr-2" />
              全部通過 ({pendingCount})
            </Button>
          )}
          <Button
            variant={isPublished ? "outline" : "default"}
            className={isPublished ? "border-green-400 text-green-700 hover:bg-green-50" : ""}
            onClick={handlePublishToggle}
            disabled={updateSetMutation.isPending || (!isPublished && approvedCount === 0)}
            title={!isPublished && approvedCount === 0 ? "需要先審核通過題目才能發布" : ""}
          >
            <Globe className="w-4 h-4 mr-2" />
            {isPublished ? "取消發布" : "發布"}
          </Button>
        </div>
      </div>

      {/* 統計 */}
      <div className="flex gap-4 text-sm">
        <span className="text-green-700 font-medium">✅ 已審核 {approvedCount} 題</span>
        {pendingCount > 0 && <span className="text-amber-600 font-medium">⏳ 待審 {pendingCount} 題</span>}
      </div>

      {/* 題目列表 */}
      {qLoading ? (
        <div className="space-y-3">
          {[1,2,3,4,5].map(i => <div key={i} className="h-24 bg-muted rounded-lg animate-pulse" />)}
        </div>
      ) : questions.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <div className="text-4xl mb-3">📭</div>
          <p>這個題庫集還沒有題目</p>
        </div>
      ) : (
        <div className="space-y-3">
          {(questions as any[]).map((q: any, idx: number) => {
            const opts: string[] = Array.isArray(q.options) ? q.options : [];
            const correctLetter = letters[q.correctIndex] ?? "?";
            const isEditing = editingId === q.id;

            return (
              <div key={q.id} className={`rounded-xl border p-4 ${q.status === "approved" ? "border-green-200 bg-green-50/40 dark:bg-green-950/10" : "border-border bg-card"}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    {/* 題號 + 狀態 */}
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-xs font-mono text-muted-foreground">#{q.sortOrder ?? idx + 1}</span>
                      {q.status === "approved" ? (
                        <Badge variant="outline" className="text-xs border-green-400 text-green-700">已通過</Badge>
                      ) : (
                        <Badge variant="secondary" className="text-xs">待審</Badge>
                      )}
                    </div>

                    {/* 題目 */}
                    <p className="text-sm font-medium leading-relaxed mb-3">{q.question}</p>

                    {/* 選項 */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {opts.map((opt: string, oi: number) => {
                        const letter = letters[oi];
                        const isCorrect = oi === q.correctIndex;
                        // 偵測選項是否已有字母前綴（如 "A. " 或 "A."）
                        const hasPrefix = /^[A-Ha-h][.、．]\s*/.test(opt);
                        const displayOpt = hasPrefix ? opt.replace(/^[A-Ha-h][.、．]\s*/, '') : opt;
                        return (
                          <div key={oi} className={`text-xs rounded-md px-3 py-1.5 ${isCorrect ? "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300 font-medium" : "bg-muted/50 text-muted-foreground"}`}>
                            <span className="font-semibold mr-1">{letter}.</span>{displayOpt}
                          </div>
                        );
                      })}
                    </div>

                    {/* 解析 */}
                    {q.explanation && (
                      <p className="text-xs text-muted-foreground mt-2 border-l-2 border-muted pl-2">
                        解析：{q.explanation}
                      </p>
                    )}
                  </div>

                  {/* 右側操作 */}
                  <div className="flex flex-col items-end gap-2 flex-shrink-0">
                    {isEditing ? (
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-muted-foreground mr-1">答案：</span>
                        <Select value={editAnswer} onValueChange={setEditAnswer}>
                          <SelectTrigger className="h-7 w-16 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {opts.map((_, oi) => (
                              <SelectItem key={oi} value={letters[oi]}>{letters[oi]}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-green-600" onClick={() => handleEditSave(q)} disabled={updateQuestionMutation.isPending}>
                          <Check className="w-3.5 h-3.5" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground" onClick={() => setEditingId(null)}>
                          <X className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1">
                        <span className="text-xs font-semibold text-green-700 mr-1">答案 {correctLetter}</span>
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => handleEditStart(q)}>
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => handleDelete(q)} disabled={deleteQuestionMutation.isPending}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
