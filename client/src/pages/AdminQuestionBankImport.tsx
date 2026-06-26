import React, { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { ArrowLeft, CheckCircle, FileJson, Loader2, Upload, Trash2, BookOpen, CheckCheck, Globe, ChevronDown, ChevronUp } from "lucide-react";
import { toast } from "sonner";

import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

type LocalQuestion = {
  question_number?: number;
  questionNo?: number;
  question?: string;
  options?: Record<string, unknown> | unknown[];
  answer?: string | number | null;
  explanation?: string | null;
  warnings?: string[];
  source_page?: number;
  source_page_start?: number;
  source_page_end?: number;
  question_type?: string;
  questionType?: string;
  has_table?: boolean;
  hasTable?: boolean;
  raw_text?: string;
};

function normalizeQuestion(raw: Record<string, unknown>): LocalQuestion {
  const question = (raw.question ?? raw.q ?? '') as string;
  const answer = (raw.answer ?? raw.ans ?? null) as string | null;
  const explanation = (raw.explanation ?? raw.explain ?? null) as string | null;
  let options = raw.options ?? raw.opts ?? undefined;
  if (options && !Array.isArray(options) && typeof options === 'object') {
    const obj = options as Record<string, unknown>;
    options = Object.entries(obj).map(([k, v]) => `${k}. ${v}`);
  }
  return {
    ...raw,
    question,
    answer,
    explanation,
    options: options as LocalQuestion['options'],
    source_page: (raw.source_page ?? raw.sourcePage ?? undefined) as number | undefined,
    warnings: (raw.warnings ?? []) as string[],
  };
}

function extractQuestions(payload: unknown): LocalQuestion[] {
  let arr: unknown[] = [];
  if (Array.isArray(payload)) arr = payload;
  else if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    if (Array.isArray(record.questions)) arr = record.questions;
    else if (Array.isArray(record.items)) arr = record.items;
  }
  return arr.map((item) => normalizeQuestion(item as Record<string, unknown>));
}

function countOptions(options: LocalQuestion["options"]): number {
  if (Array.isArray(options)) return options.filter(Boolean).length;
  if (!options || typeof options !== "object") return 0;
  return ["A", "B", "C", "D", "E", "F", "G", "H"].filter((key) => Boolean((options as Record<string, unknown>)[key])).length;
}

function inferMaxPage(questions: LocalQuestion[]): number {
  return questions.reduce((max, question) => {
    const page = question.source_page_end ?? question.source_page ?? question.source_page_start ?? 0;
    return Math.max(max, Number(page) || 0);
  }, 0);
}

export default function AdminQuestionBankImport() {
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const [fileName, setFileName] = useState("");
  const [questions, setQuestions] = useState<LocalQuestion[]>([]);
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [selectedSetId, setSelectedSetId] = useState("");
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [showImportForm, setShowImportForm] = useState(false);
  const [form, setForm] = useState({
    title: "",
    subject: "",
    examYear: "",
    examName: "",
    description: "",
  });

  const utils = trpc.useUtils();
  const { data: sets = [], isLoading: setsLoading } = trpc.questionBankAdmin.listSets.useQuery({ status: "all", noBookLink: true });

  const importMutation = trpc.questionBankAdmin.importLocalQuestions.useMutation({
    onSuccess: (result) => {
      const imported = "imported" in result ? result.imported : 0;
      if (!result.bankSetId) {
        toast.success(`已檢查 ${imported} 題`);
        return;
      }
      toast.success(`已匯入 ${imported} 題到題庫`);
      utils.questionBankAdmin.listSets.invalidate();
      setShowImportForm(false);
      setQuestions([]);
      setFileName("");
      setForm({ title: "", subject: "", examYear: "", examName: "", description: "" });
    },
    onError: (error) => toast.error(`匯入失敗：${error.message}`),
  });

  const updateSetMutation = trpc.questionBankAdmin.updateSet.useMutation({
    onSuccess: () => {
      utils.questionBankAdmin.listSets.invalidate();
    },
    onError: (error) => toast.error(`操作失敗：${error.message}`),
  });

  const deleteSetMutation = trpc.questionBankAdmin.deleteSet.useMutation({
    onSuccess: () => {
      toast.success("題庫集已刪除");
      utils.questionBankAdmin.listSets.invalidate();
    },
    onError: (error) => toast.error(`刪除失敗：${error.message}`),
  });

  const batchReviewMutation = trpc.questionBankAdmin.batchReview.useMutation({
    onSuccess: (result) => {
      toast.success(`已審核通過 ${result.updated} 題`);
      utils.questionBankAdmin.listSets.invalidate();
    },
    onError: (error) => toast.error(`審核失敗：${error.message}`),
  });

  const handleApproveAll = async (setId: number, pendingCount: number) => {
    if (pendingCount === 0) {
      toast.info("沒有待審題目");
      return;
    }
    // 取得該 set 的所有 pending 題目 ID（listQuestions 回傳陣列）
    const rows = await utils.questionBankAdmin.listQuestions.fetch({ bankSetId: setId, status: 'pending' });
    const ids = (rows as any[]).map((q: any) => q.id);
    if (ids.length === 0) {
      toast.info("沒有待審題目");
      return;
    }
    batchReviewMutation.mutate({ ids, status: 'approved' });
  };

  const handlePublishToggle = (setId: number, currentStatus: string) => {
    const newStatus = currentStatus === 'published' ? 'draft' : 'published';
    updateSetMutation.mutate({ id: setId, status: newStatus });
    toast.success(newStatus === 'published' ? '已發布！學生可在考古題庫看到此題庫' : '已取消發布');
  };

  const handleDelete = (setId: number, title: string) => {
    if (!confirm(`確定要刪除「${title}」及其所有題目嗎？此操作無法復原。`)) return;
    deleteSetMutation.mutate({ id: setId });
  };

  const stats = useMemo(() => {
    const warningCount = questions.filter((question) => (question.warnings || []).length > 0).length;
    const missingAnswer = questions.filter((question) => countOptions(question.options) >= 2 && !question.answer).length;
    const missingOptions = questions.filter((question) => countOptions(question.options) < 2).length;
    return {
      total: questions.length,
      warningCount,
      missingAnswer,
      missingOptions,
      maxPage: inferMaxPage(questions),
    };
  }, [questions]);

  const handleFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || "");
        const parsed = JSON.parse(text);
        const extracted = extractQuestions(parsed);
        if (extracted.length === 0) {
          toast.error("這個 JSON 裡沒有找到 questions 陣列");
          return;
        }
        setFileName(file.name);
        setQuestions(extracted);
        setForm((current) => ({
          ...current,
          title: current.title || file.name.replace(/\.json$/i, ""),
        }));
        toast.success(`已讀取 ${extracted.length} 題`);
      } catch (error) {
        toast.error(`JSON 解析失敗：${error instanceof Error ? error.message : "未知錯誤"}`);
      }
    };
    reader.onerror = () => toast.error("讀取檔案失敗");
    reader.readAsText(file, "utf-8");
  };

  const submitImport = () => {
    if (questions.length === 0) {
      toast.error("請先選擇 questions.json");
      return;
    }
    if (mode === "new" && !form.title.trim()) {
      toast.error("請輸入題庫名稱");
      return;
    }
    if (mode === "existing" && !selectedSetId) {
      toast.error("請選擇既有題庫");
      return;
    }

    importMutation.mutate({
      bankSetId: mode === "existing" ? Number(selectedSetId) : undefined,
      createSet: mode === "new" ? {
        title: form.title.trim(),
        subject: form.subject.trim() || undefined,
        examYear: form.examYear ? Number(form.examYear) : undefined,
        examName: form.examName.trim() || undefined,
        totalPages: stats.maxPage || undefined,
        description: form.description.trim() || undefined,
      } : undefined,
      questions: questions as any,
      defaultSourceLabel: form.examName.trim() || form.title.trim() || undefined,
      replaceExisting,
    });
  };

  if (!user || user.role !== "admin") {
    return <div className="flex items-center justify-center min-h-screen text-muted-foreground">沒有權限</div>;
  }

  const preview = questions.slice(0, 8);

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* 頁面標題 */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate("/admin/question-bank-center")}>
            <ArrowLeft className="w-4 h-4 mr-2" />
            返回題庫中心
          </Button>
          <div>
            <h1 className="text-2xl font-bold">📚 考古題庫管理</h1>
            <p className="text-sm text-muted-foreground mt-1">管理考古題庫集，審核題目後發布讓學生練習。</p>
          </div>
        </div>
        <Button onClick={() => setShowImportForm(!showImportForm)} variant={showImportForm ? "outline" : "default"}>
          <Upload className="w-4 h-4 mr-2" />
          {showImportForm ? "收起匯入表單" : "+ 匯入新題庫"}
        </Button>
      </div>

      {/* ── 題庫集列表 ── */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BookOpen className="w-5 h-5" />
            已匯入的題庫集
            <Badge variant="secondary" className="ml-1">{sets.length}</Badge>
          </CardTitle>
          <CardDescription>點「全部通過」審核所有待審題目，再點「發布」讓學生可以練習。</CardDescription>
        </CardHeader>
        <CardContent>
          {setsLoading ? (
            <div className="space-y-3">
              {[1,2,3].map(i => <div key={i} className="h-16 bg-muted rounded-lg animate-pulse" />)}
            </div>
          ) : sets.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground">
              <div className="text-4xl mb-3">📭</div>
              <p>尚未匯入任何題庫，點右上角「+ 匯入新題庫」開始</p>
            </div>
          ) : (
            <div className="space-y-3">
              {sets.map((set) => {
                const totalQ = (set.questionCount ?? 0) + (set.pendingCount ?? 0);
                const approvedQ = set.questionCount ?? 0;
                const pendingQ = set.pendingCount ?? 0;
                const isPublished = set.status === 'published';
                return (
                  <div key={set.id} className={`flex items-center gap-4 rounded-xl border px-4 py-3 ${isPublished ? 'border-green-200 bg-green-50 dark:bg-green-950/20 dark:border-green-800' : 'border-border bg-card'}`}>
                    {/* 左側資訊 */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-sm truncate">{set.title}</span>
                        {isPublished ? (
                          <Badge className="bg-green-600 text-white text-xs">已發布</Badge>
                        ) : (
                          <Badge variant="secondary" className="text-xs">草稿</Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground flex-wrap">
                        {set.subject && <span>📌 {set.subject}</span>}
                        {set.examYear && <span>📅 {set.examYear} 年</span>}
                        {set.examName && <span>📝 {set.examName}</span>}
                        <span className="text-green-700 dark:text-green-400">✅ 已審核 {approvedQ} 題</span>
                        {pendingQ > 0 && <span className="text-amber-600">⏳ 待審 {pendingQ} 題</span>}
                      </div>
                    </div>

                    {/* 右側操作按鈕 */}
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {/* 全部通過 */}
                      {pendingQ > 0 && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-xs border-amber-400 text-amber-700 hover:bg-amber-50"
                          onClick={() => handleApproveAll(set.id, pendingQ)}
                          disabled={batchReviewMutation.isPending}
                        >
                          <CheckCheck className="w-3.5 h-3.5 mr-1" />
                          全部通過 ({pendingQ})
                        </Button>
                      )}

                      {/* 發布/取消發布 */}
                      <Button
                        size="sm"
                        variant={isPublished ? "outline" : "default"}
                        className={`text-xs ${isPublished ? 'border-green-400 text-green-700 hover:bg-green-50' : ''}`}
                        onClick={() => handlePublishToggle(set.id, set.status)}
                        disabled={updateSetMutation.isPending || (!isPublished && approvedQ === 0)}
                        title={!isPublished && approvedQ === 0 ? '需要先審核通過題目才能發布' : ''}
                      >
                        <Globe className="w-3.5 h-3.5 mr-1" />
                        {isPublished ? '取消發布' : '發布'}
                      </Button>

                      {/* 編輯 */}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-xs"
                        onClick={() => navigate(`/admin/question-bank-center/${set.id}`)}
                      >
                        編輯
                      </Button>

                      {/* 刪除 */}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-xs text-destructive hover:text-destructive"
                        onClick={() => handleDelete(set.id, set.title)}
                        disabled={deleteSetMutation.isPending}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── 匯入表單（可收合） ── */}
      {showImportForm && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-semibold">匯入新題庫</h2>
            <Button onClick={submitImport} disabled={importMutation.isPending || questions.length === 0}>
              {importMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Upload className="w-4 h-4 mr-2" />}
              匯入題庫
            </Button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-6">
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>匯入位置</CardTitle>
                  <CardDescription>可以建立新題庫，也可以匯進既有題庫。</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Select value={mode} onValueChange={(value) => setMode(value as "new" | "existing")}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="new">建立新題庫</SelectItem>
                      <SelectItem value="existing">匯入既有題庫</SelectItem>
                    </SelectContent>
                  </Select>

                  {mode === "existing" ? (
                    <Select value={selectedSetId} onValueChange={setSelectedSetId}>
                      <SelectTrigger><SelectValue placeholder="選擇題庫" /></SelectTrigger>
                      <SelectContent>
                        {sets.map((set) => (
                          <SelectItem key={set.id} value={String(set.id)}>{set.title}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <div className="space-y-3">
                      <div>
                        <Label>題庫名稱</Label>
                        <Input value={form.title} onChange={(e) => setForm((current) => ({ ...current, title: e.target.value }))} />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <Label>科目</Label>
                          <Input value={form.subject} onChange={(e) => setForm((current) => ({ ...current, subject: e.target.value }))} />
                        </div>
                        <div>
                          <Label>年度</Label>
                          <Input type="number" value={form.examYear} onChange={(e) => setForm((current) => ({ ...current, examYear: e.target.value }))} />
                        </div>
                      </div>
                      <div>
                        <Label>考試名稱</Label>
                        <Input value={form.examName} onChange={(e) => setForm((current) => ({ ...current, examName: e.target.value }))} />
                      </div>
                      <div>
                        <Label>備註</Label>
                        <Textarea value={form.description} onChange={(e) => setForm((current) => ({ ...current, description: e.target.value }))} rows={2} />
                      </div>
                    </div>
                  )}

                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox checked={replaceExisting} onCheckedChange={(checked) => setReplaceExisting(Boolean(checked))} />
                    匯入前清空目標題庫既有題目
                  </label>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="flex items-center gap-2"><FileJson className="w-5 h-5" /> 選擇檔案 / 貼上 JSON</CardTitle>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const prompt = `請閱讀這份 PDF 中的所有選擇題，將每一道題目完整提取，輸出為 JSON 陣列格式，不要加說明文字。\n\n格式：\n[{"question_number":1,"question":"題目內容","options":{"A":"選項一","B":"選項二","C":"選項三","D":"選項四"},"answer":"A","explanation":"解析（若無填空）","source_page":頁碼}]`;
                        navigator.clipboard.writeText(prompt).then(() => toast.success('已複製拆題 Prompt！去 Google AI / ChatGPT 貼上並上傳 PDF'));
                      }}
                    >
                      📋 複製拆題 Prompt
                    </Button>
                  </div>
                  <CardDescription>上傳 .json 檔案，或直接貼上 AI 回傳的 JSON 文字。</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Input
                    type="file"
                    accept="application/json,.json"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) handleFile(file);
                    }}
                  />
                  {fileName && <div className="text-sm text-muted-foreground break-all">{fileName}</div>}
                  <div className="relative">
                    <div className="absolute inset-x-0 -top-2 flex items-center justify-center">
                      <span className="bg-white dark:bg-card px-2 text-xs text-muted-foreground">或直接貼上 JSON 文字</span>
                    </div>
                    <div className="border rounded-md pt-3">
                      <Textarea
                        placeholder='貼上 Google AI / ChatGPT 回傳的 JSON 陣列...'
                        rows={5}
                        className="border-0 focus-visible:ring-0 resize-none text-xs font-mono"
                        onChange={(e) => {
                          const text = e.target.value.trim();
                          if (!text) return;
                          try {
                            const parsed = JSON.parse(text);
                            const extracted = extractQuestions(parsed);
                            if (extracted.length > 0) {
                              setFileName('（貼上文字）');
                              setQuestions(extracted);
                              toast.success(`已讀取 ${extracted.length} 題`);
                            }
                          } catch {
                            // 還在輸入中，忽略錯誤
                          }
                        }}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <div className="rounded-md border p-3"><div className="text-muted-foreground">題數</div><div className="text-xl font-semibold">{stats.total}</div></div>
                    <div className="rounded-md border p-3"><div className="text-muted-foreground">頁數</div><div className="text-xl font-semibold">{stats.maxPage || "-"}</div></div>
                    <div className="rounded-md border p-3"><div className="text-muted-foreground">警告</div><div className="text-xl font-semibold">{stats.warningCount}</div></div>
                    <div className="rounded-md border p-3"><div className="text-muted-foreground">缺答案</div><div className="text-xl font-semibold">{stats.missingAnswer}</div></div>
                  </div>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>預覽</CardTitle>
                <CardDescription>前 8 題預覽，匯入後會在題庫中心以待審狀態顯示。</CardDescription>
              </CardHeader>
              <CardContent>
                {preview.length === 0 ? (
                  <div className="text-center py-16 text-muted-foreground">尚未讀取 JSON</div>
                ) : (
                  <div className="space-y-3">
                    {preview.map((question, index) => {
                      const optionCount = countOptions(question.options);
                      return (
                        <div key={index} className="rounded-md border p-4">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="font-medium line-clamp-2">
                                {question.question_number ?? question.questionNo ?? index + 1}. {question.question || question.raw_text || "(無題目文字)"}
                              </div>
                              <div className="text-sm text-muted-foreground mt-2">
                                選項 {optionCount} 個 · 答案 {question.answer ?? "-"} · 頁 {question.source_page_start ?? question.source_page ?? "-"}
                              </div>
                            </div>
                            {(question.warnings || []).length > 0 ? (
                              <Badge variant="secondary">{question.warnings?.length} warning</Badge>
                            ) : (
                              <Badge variant="outline" className="gap-1"><CheckCircle className="w-3 h-3" /> OK</Badge>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
