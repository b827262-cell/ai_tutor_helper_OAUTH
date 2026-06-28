import React, { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { CheckCircle, FileJson, Loader2, Upload, Trash2, BookOpen, CheckCheck, Globe } from "lucide-react";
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

// ─── 分批匯入表單元件 ─────────────────────────────────────────────────────────
function ImportFormPanel({
  sets,
  onSuccess,
}: {
  sets: any[];
  onSuccess: () => void;
}) {
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [selectedSetId, setSelectedSetId] = useState("");
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [form, setForm] = useState({ title: "", subject: "", examYear: "", examName: "", description: "" });
  const [pageFrom, setPageFrom] = useState("");
  const [pageTo, setPageTo] = useState("");
  const [jsonText, setJsonText] = useState("");
  const [questions, setQuestions] = useState<LocalQuestion[]>([]);
  const [fileName, setFileName] = useState("");
  const [batchLog, setBatchLog] = useState<{ pages: string; count: number; time: string }[]>([]);

  const importMutation = trpc.questionBankAdmin.importLocalQuestions.useMutation({
    onSuccess: (result) => {
      const imported = "imported" in result ? result.imported : 0;
      const pagesLabel = (pageFrom || pageTo) ? `P${pageFrom || '?'}-${pageTo || '?'}` : '未指定頁碼';
      setBatchLog(prev => [{ pages: pagesLabel, count: imported, time: new Date().toLocaleTimeString() }, ...prev]);
      toast.success(`已將 ${imported} 題追加到題庫！`);
      // 清空 JSON 區塊，保留題庫資訊和頁碼
      setQuestions([]);
      setFileName("");
      setJsonText("");
      setPageFrom(prev => pageTo ? String(Number(pageTo) + 1) : prev);
      setPageTo("");
      onSuccess();
    },
    onError: (error) => toast.error(`匯入失敗：${error.message}`),
  });

  const stats = useMemo(() => {
    const warningCount = questions.filter((q) => (q.warnings || []).length > 0).length;
    const missingAnswer = questions.filter((q) => countOptions(q.options) >= 2 && !q.answer).length;
    return { total: questions.length, warningCount, missingAnswer };
  }, [questions]);

  const handleFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || "");
        const parsed = JSON.parse(text);
        const extracted = extractQuestions(parsed);
        if (extracted.length === 0) { toast.error("這個 JSON 裡沒有找到 questions 陣列"); return; }
        setFileName(file.name);
        setQuestions(extracted);
        setJsonText(text);
        toast.success(`已讀取 ${extracted.length} 題`);
      } catch (error) {
        toast.error(`JSON 解析失敗：${error instanceof Error ? error.message : "未知錯誤"}`);
      }
    };
    reader.onerror = () => toast.error("讀取檔案失敗");
    reader.readAsText(file, "utf-8");
  };

  const handlePasteJson = (text: string) => {
    if (!text.trim()) return;
    try {
      const parsed = JSON.parse(text);
      const extracted = extractQuestions(parsed);
      if (extracted.length > 0) {
        setFileName('（貼上文字）');
        setQuestions(extracted);
        toast.success(`已讀取 ${extracted.length} 題`);
      }
    } catch { /* 還在輸入中 */ }
  };

  const generatePrompt = () => {
    const pageInfo = (pageFrom || pageTo)
      ? `\n\n請只處理第 ${pageFrom || '?'} 頁到第 ${pageTo || '?'} 頁的內容。`
      : '';
    return `請閱讀這份 PDF 中的所有選擇題，將每一道題目完整提取，輸出為 JSON 陣列格式，不要加說明文字。${pageInfo}

格式：
[{"question_number":1,"question":"題目內容","options":{"A":"選項一","B":"選項二","C":"選項三","D":"選項四"},"answer":"A","explanation":"解析","source_page":頁碼}]

注意：
- 每選項不要加 A. B. C. D. 前綴，直接寫選項內容
- answer 填寫正確答案的字母（A/B/C/D）
- explanation 填寫解析，若無則填空字串
- source_page 填寫題目所在頁碼`;
  };

  const submitImport = () => {
    if (questions.length === 0) { toast.error("請先讀取 JSON"); return; }
    if (mode === "new" && !form.title.trim()) { toast.error("請輸入題庫名稱"); return; }
    if (mode === "existing" && !selectedSetId) { toast.error("請選擇既有題庫"); return; }
    importMutation.mutate({
      bankSetId: mode === "existing" ? Number(selectedSetId) : undefined,
      createSet: mode === "new" ? {
        title: form.title.trim(),
        subject: form.subject.trim() || undefined,
        examYear: form.examYear ? Number(form.examYear) : undefined,
        examName: form.examName.trim() || undefined,
        description: form.description.trim() || undefined,
      } : undefined,
      questions: questions as any,
      defaultSourceLabel: form.examName.trim() || form.title.trim() || undefined,
      replaceExisting,
    });
  };

  const preview = questions.slice(0, 5);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h2 className="text-lg font-semibold">匯入新題庫</h2>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-6">
        {/* 左欄：題庫資訊 + Prompt + JSON 輸入 */}
        <div className="space-y-4">

          {/* ① 題庫資訊 */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">① 題庫資訊</CardTitle>
              <CardDescription>建立新題庫或選擇既有題庫追加題目。</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Select value={mode} onValueChange={(value) => setMode(value as "new" | "existing")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="new">建立新題庫</SelectItem>
                  <SelectItem value="existing">追加到既有題庫</SelectItem>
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
                <div className="space-y-2">
                  <div>
                    <Label className="text-xs">題庫名稱</Label>
                    <Input placeholder="如：地方政府特考三等-法制" value={form.title} onChange={(e) => setForm(c => ({ ...c, title: e.target.value }))} />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label className="text-xs">科目</Label>
                      <Input placeholder="如：民法" value={form.subject} onChange={(e) => setForm(c => ({ ...c, subject: e.target.value }))} />
                    </div>
                    <div>
                      <Label className="text-xs">年度</Label>
                      <Input type="number" placeholder="如：114" value={form.examYear} onChange={(e) => setForm(c => ({ ...c, examYear: e.target.value }))} />
                    </div>
                  </div>
                  <div>
                    <Label className="text-xs">考試名稱</Label>
                    <Input placeholder="如：地方政府特考三等-法制" value={form.examName} onChange={(e) => setForm(c => ({ ...c, examName: e.target.value }))} />
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* ② 指定頁碼 + 複製 Prompt */}
          <Card className="border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/20">
            <CardHeader className="pb-3">
              <CardTitle className="text-base text-blue-800 dark:text-blue-200">② 複製 Prompt 給 Google AI</CardTitle>
              <CardDescription>PDF 題目很多時，可以分批處理，每次指定頁碼範圍。</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-2">
                <div className="flex-1">
                  <Label className="text-xs">起始頁</Label>
                  <Input type="number" placeholder="如：1" value={pageFrom} onChange={e => setPageFrom(e.target.value)} />
                </div>
                <div className="pt-5 text-muted-foreground text-sm">~</div>
                <div className="flex-1">
                  <Label className="text-xs">結束頁</Label>
                  <Input type="number" placeholder="如：30" value={pageTo} onChange={e => setPageTo(e.target.value)} />
                </div>
              </div>
              {(pageFrom || pageTo) && (
                <div className="text-xs text-blue-700 dark:text-blue-300 bg-blue-100 dark:bg-blue-900/40 rounded-lg px-3 py-2">
                  將要拆解第 {pageFrom || '?'} 頁 ~ 第 {pageTo || '?'} 頁
                </div>
              )}
              <Button
                className="w-full bg-blue-600 hover:bg-blue-700 text-white"
                onClick={() => {
                  const prompt = generatePrompt();
                  navigator.clipboard.writeText(prompt).then(() =>
                    toast.success(`已複製 Prompt！請上傳 PDF 給 Google AI 並貼上此 Prompt`)
                  );
                }}
              >
                📋 複製拆題 Prompt{(pageFrom || pageTo) ? ` (P${pageFrom || '?'}-${pageTo || '?'})` : ''}
              </Button>
              <p className="text-xs text-muted-foreground">
                小提示：Google AI Studio 可上傳 PDF，貼上 Prompt 後會回傳 JSON，再貼到下方区塊。
              </p>
            </CardContent>
          </Card>

          {/* ③ 貼上 JSON */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <FileJson className="w-4 h-4" />
                ③ 貼入 AI 回傳的 JSON
              </CardTitle>
              <CardDescription>貼上 JSON 後自動讀取題目。</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Input
                type="file"
                accept="application/json,.json"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) handleFile(file);
                }}
              />
              {fileName && <div className="text-xs text-muted-foreground break-all">{fileName}</div>}
              <Textarea
                placeholder='[第一批完成後貼入第二批的 JSON...]

如：[{"question_number":1,"question":"...","options":{"A":"..."},"answer":"A"}]'
                rows={6}
                value={jsonText}
                className="text-xs font-mono resize-none"
                onChange={(e) => {
                  setJsonText(e.target.value);
                  handlePasteJson(e.target.value);
                }}
              />
              {stats.total > 0 && (
                <div className="flex gap-2">
                  <div className="flex-1 rounded-lg bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-800 p-2 text-center">
                    <div className="text-xs text-muted-foreground">讀到題數</div>
                    <div className="text-lg font-bold text-green-700 dark:text-green-300">{stats.total}</div>
                  </div>
                  {stats.warningCount > 0 && (
                    <div className="flex-1 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-2 text-center">
                      <div className="text-xs text-muted-foreground">警告</div>
                      <div className="text-lg font-bold text-amber-600">{stats.warningCount}</div>
                    </div>
                  )}
                  {stats.missingAnswer > 0 && (
                    <div className="flex-1 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 p-2 text-center">
                      <div className="text-xs text-muted-foreground">缺答案</div>
                      <div className="text-lg font-bold text-red-600">{stats.missingAnswer}</div>
                    </div>
                  )}
                </div>
              )}
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <Checkbox checked={replaceExisting} onCheckedChange={(checked) => setReplaceExisting(Boolean(checked))} />
                匯入前清空目標題庫既有題目
              </label>
              <Button
                className="w-full"
                onClick={submitImport}
                disabled={importMutation.isPending || questions.length === 0}
              >
                {importMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Upload className="w-4 h-4 mr-2" />}
                {importMutation.isPending ? '匯入中...' : `✓ 將 ${stats.total || 0} 題追加到題庫`}
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* 右欄：預覽 + 分批記錄 */}
        <div className="space-y-4">
          {/* 預覽 */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">題目預覽</CardTitle>
              <CardDescription>前 5 題預覽——確認拆解結果正確再按「追加到題庫」。</CardDescription>
            </CardHeader>
            <CardContent>
              {preview.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <div className="text-4xl mb-3">📝</div>
                  <p className="text-sm">請先複製 Prompt 給 Google AI，<br/>再將回傳的 JSON 貼到左方。</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {preview.map((question, index) => {
                    const optionCount = countOptions(question.options);
                    return (
                      <div key={index} className="rounded-lg border p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="font-medium text-sm line-clamp-2">
                              {question.question_number ?? question.questionNo ?? index + 1}. {question.question || question.raw_text || "(無題目文字)"}
                            </div>
                            <div className="text-xs text-muted-foreground mt-1">
                              選項 {optionCount} 個 · 答案 <span className="font-medium text-green-700 dark:text-green-400">{question.answer ?? "-"}</span>
                              {question.source_page && ` · P${question.source_page}`}
                            </div>
                          </div>
                          {(question.warnings || []).length > 0 ? (
                            <Badge variant="secondary" className="text-xs shrink-0">警告</Badge>
                          ) : (
                            <Badge variant="outline" className="gap-1 text-xs shrink-0"><CheckCircle className="w-3 h-3" /> OK</Badge>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* 分批匯入記錄 */}
          {batchLog.length > 0 && (
            <Card className="border-green-200 dark:border-green-800">
              <CardHeader className="pb-3">
                <CardTitle className="text-base text-green-700 dark:text-green-300">✅ 分批匯入記錄</CardTitle>
                <CardDescription>本次工作左已完成的分批。</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {batchLog.map((log, i) => (
                    <div key={i} className="flex items-center justify-between text-sm rounded-lg bg-green-50 dark:bg-green-950/30 px-3 py-2">
                      <span className="font-medium text-green-800 dark:text-green-200">{log.pages}</span>
                      <span className="text-muted-foreground">+{log.count} 題</span>
                      <span className="text-xs text-muted-foreground">{log.time}</span>
                    </div>
                  ))}
                  <div className="text-xs text-muted-foreground text-right pt-1">
                    本次共追加 {batchLog.reduce((s, l) => s + l.count, 0)} 題
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AdminQuestionBankImport() {
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const [showImportForm, setShowImportForm] = useState(false);
  // inline 編輯 state
  const [editingSetId, setEditingSetId] = useState<number | null>(null);
  const [editingFields, setEditingFields] = useState<{ title: string; examYear: string; examName: string }>({ title: '', examYear: '', examName: '' });

  const utils = trpc.useUtils();
  const { data: sets = [], isLoading: setsLoading } = trpc.questionBankAdmin.listSets.useQuery({ status: "all", noBookLink: true });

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

  const startEdit = (set: { id: number; title: string; examYear?: number | null; examName?: string | null }) => {
    setEditingSetId(set.id);
    setEditingFields({ title: set.title, examYear: set.examYear ? String(set.examYear) : '', examName: set.examName ?? '' });
  };

  const saveEdit = (setId: number) => {
    if (!editingFields.title.trim()) { toast.error('標題不能為空'); return; }
    updateSetMutation.mutate({
      id: setId,
      title: editingFields.title.trim(),
      examYear: editingFields.examYear ? Number(editingFields.examYear) : undefined,
      examName: editingFields.examName.trim() || undefined,
    }, {
      onSuccess: () => { setEditingSetId(null); toast.success('已儲存'); },
    });
  };

  if (!user || user.role !== "admin") {
    return <div className="flex items-center justify-center min-h-screen text-muted-foreground">沒有權限</div>;
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* 頁面標題 */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">📚 考古題庫管理</h1>
          <p className="text-sm text-muted-foreground mt-1">管理考古題庫集，審核題目後發布讓學生練習。</p>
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
                      {editingSetId === set.id ? (
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Input
                              className="h-7 text-sm w-48"
                              value={editingFields.title}
                              onChange={e => setEditingFields(f => ({ ...f, title: e.target.value }))}
                              placeholder="標題"
                              onKeyDown={e => { if (e.key === 'Enter') saveEdit(set.id); if (e.key === 'Escape') setEditingSetId(null); }}
                              autoFocus
                            />
                            <Input
                              className="h-7 text-sm w-20"
                              value={editingFields.examYear}
                              onChange={e => setEditingFields(f => ({ ...f, examYear: e.target.value }))}
                              placeholder="年度"
                              type="number"
                              onKeyDown={e => { if (e.key === 'Enter') saveEdit(set.id); if (e.key === 'Escape') setEditingSetId(null); }}
                            />
                            <Input
                              className="h-7 text-sm w-40"
                              value={editingFields.examName}
                              onChange={e => setEditingFields(f => ({ ...f, examName: e.target.value }))}
                              placeholder="考試名稱"
                              onKeyDown={e => { if (e.key === 'Enter') saveEdit(set.id); if (e.key === 'Escape') setEditingSetId(null); }}
                            />
                            <Button size="sm" className="h-7 text-xs px-2" onClick={() => saveEdit(set.id)} disabled={updateSetMutation.isPending}>儲存</Button>
                            <Button size="sm" variant="ghost" className="h-7 text-xs px-2" onClick={() => setEditingSetId(null)}>取消</Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className="font-medium text-sm truncate cursor-pointer hover:text-primary hover:underline"
                              onClick={() => startEdit(set)}
                              title="點擊編輯"
                            >{set.title}</span>
                            {isPublished ? (
                              <Badge className="bg-green-600 text-white text-xs">已發布</Badge>
                            ) : (
                              <Badge variant="secondary" className="text-xs">草稿</Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground flex-wrap">
                            {set.subject && <span>📌 {set.subject}</span>}
                            {set.examYear && (
                              <span
                                className="cursor-pointer hover:text-primary hover:underline"
                                onClick={() => startEdit(set)}
                                title="點擊編輯年度"
                              >📅 {set.examYear} 年</span>
                            )}
                            {set.examName && (
                              <span
                                className="cursor-pointer hover:text-primary hover:underline"
                                onClick={() => startEdit(set)}
                                title="點擊編輯考試名稱"
                              >📝 {set.examName}</span>
                            )}
                            <span className="text-green-700 dark:text-green-400">✅ 已審核 {approvedQ} 題</span>
                            {pendingQ > 0 && <span className="text-amber-600">⏳ 待審 {pendingQ} 題</span>}
                          </div>
                        </>
                      )}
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
                        onClick={() => navigate(`/admin/exam-set-edit/${set.id}`)}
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
        <ImportFormPanel
          sets={sets}
          onSuccess={() => {
            utils.questionBankAdmin.listSets.invalidate();
            setShowImportForm(false);
          }}
        />
      )}
    </div>
  );
}
