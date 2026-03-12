/**
 * 智能題庫 - 後台管理頁面
 * 功能：素材管理（上傳 PDF/Word 或貼 URL）、AI 出題、題庫管理（含題目編輯）
 */
import { useState, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { AdminNavbar } from "@/components/AdminNavbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import {
  Upload, Link, FileText, Trash2, RefreshCw, Plus, BookOpen,
  Eye, EyeOff, Edit, Check, X, ChevronDown, ChevronUp, Loader2,
  Brain, Settings, AlertCircle, CheckCircle2, Clock
} from "lucide-react";

// ==================== 素材管理 Tab ====================
function SourcesTab() {
  const utils = trpc.useUtils();
  const [showUploadDialog, setShowUploadDialog] = useState(false);
  const [uploadMode, setUploadMode] = useState<'file' | 'url'>('file');
  const [uploadForm, setUploadForm] = useState({
    title: '',
    sourceType: 'lecture' as 'lecture' | 'exam',
    category: '',
    fileUrl: '',
    fileType: 'pdf' as 'pdf' | 'word',
  });
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);

  const { data: sources = [], isLoading, refetch } = trpc.aiSources.list.useQuery(undefined, {
    refetchInterval: (data) => {
      // 如果有素材在處理中，每 3 秒刷新
      const hasProcessing = (data as any)?.some?.((s: any) => s.status === 'processing');
      return hasProcessing ? 3000 : false;
    },
  });

  const deleteMutation = trpc.aiSources.delete.useMutation({
    onSuccess: () => { toast.success('素材已刪除'); utils.aiSources.list.invalidate(); setDeleteId(null); },
    onError: (e) => toast.error(e.message),
  });

  const reprocessMutation = trpc.aiSources.reprocess.useMutation({
    onSuccess: () => { toast.success('已重新解析'); utils.aiSources.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const createFromUrlMutation = trpc.aiSources.createFromUrl.useMutation({
    onSuccess: () => {
      toast.success('素材已新增，正在解析中...');
      utils.aiSources.list.invalidate();
      setShowUploadDialog(false);
      resetForm();
    },
    onError: (e) => toast.error(e.message),
  });

  const resetForm = () => {
    setUploadForm({ title: '', sourceType: 'lecture', category: '', fileUrl: '', fileType: 'pdf' });
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    if (!uploadForm.title) {
      setUploadForm(f => ({ ...f, title: file.name.replace(/\.(pdf|docx?|doc)$/i, '') }));
    }
  };

  const handleUpload = async () => {
    if (!uploadForm.title) { toast.error('請填寫素材標題'); return; }
    if (uploadMode === 'url') {
      if (!uploadForm.fileUrl) { toast.error('請填寫 PDF URL'); return; }
      createFromUrlMutation.mutate({
        title: uploadForm.title,
        sourceType: uploadForm.sourceType,
        category: uploadForm.category || undefined,
        fileUrl: uploadForm.fileUrl,
        fileType: uploadForm.fileType,
      });
    } else {
      if (!selectedFile) { toast.error('請選擇檔案'); return; }
      setIsUploading(true);
      try {
        const formData = new FormData();
        formData.append('file', selectedFile);
        formData.append('title', uploadForm.title);
        formData.append('sourceType', uploadForm.sourceType);
        if (uploadForm.category) formData.append('category', uploadForm.category);
        const resp = await fetch('/api/ai-question-source/upload', { method: 'POST', body: formData });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || '上傳失敗');
        toast.success('素材已上傳，正在解析中...');
        utils.aiSources.list.invalidate();
        setShowUploadDialog(false);
        resetForm();
      } catch (e: any) {
        toast.error(e.message);
      } finally {
        setIsUploading(false);
      }
    }
  };

  const statusBadge = (status: string) => {
    const map: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
      uploading: { label: '上傳中', variant: 'secondary' },
      processing: { label: '解析中', variant: 'secondary' },
      ready: { label: '就緒', variant: 'default' },
      error: { label: '錯誤', variant: 'destructive' },
    };
    const info = map[status] || { label: status, variant: 'outline' };
    return <Badge variant={info.variant}>{info.label}</Badge>;
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">素材管理</h2>
          <p className="text-sm text-muted-foreground">上傳教材或考題 PDF/Word，供 AI 出題使用</p>
        </div>
        <Button onClick={() => setShowUploadDialog(true)}>
          <Plus className="w-4 h-4 mr-2" />新增素材
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin" /></div>
      ) : sources.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-muted-foreground">
            <FileText className="w-12 h-12 mb-3 opacity-30" />
            <p>尚無素材，請點擊「新增素材」上傳</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {sources.map((source: any) => (
            <Card key={source.id} className="p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium">{source.title}</span>
                    {statusBadge(source.status)}
                    <Badge variant="outline">{source.sourceType === 'lecture' ? '教材' : '考題'}</Badge>
                    <Badge variant="outline">{source.fileType.toUpperCase()}</Badge>
                    {source.category && <Badge variant="secondary">{source.category}</Badge>}
                  </div>
                  {source.errorMessage && (
                    <p className="text-xs text-destructive mt-1">{source.errorMessage}</p>
                  )}
                  <p className="text-xs text-muted-foreground mt-1">
                    {source.fileName || source.fileUrl?.substring(0, 60)}
                    {source.extractedText && ` · 已提取 ${source.extractedText.length} 字`}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {source.status === 'error' && (
                    <Button variant="ghost" size="sm" onClick={() => reprocessMutation.mutate({ id: source.id })}>
                      <RefreshCw className="w-4 h-4" />
                    </Button>
                  )}
                  {source.status === 'processing' && (
                    <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                  )}
                  <Button variant="ghost" size="sm" onClick={() => setDeleteId(source.id)}>
                    <Trash2 className="w-4 h-4 text-destructive" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* 新增素材 Dialog */}
      <Dialog open={showUploadDialog} onOpenChange={setShowUploadDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>新增素材</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex gap-2">
              <Button
                variant={uploadMode === 'file' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setUploadMode('file')}
              >
                <Upload className="w-4 h-4 mr-1" />上傳檔案
              </Button>
              <Button
                variant={uploadMode === 'url' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setUploadMode('url')}
              >
                <Link className="w-4 h-4 mr-1" />貼上 URL
              </Button>
            </div>
            <div className="space-y-3">
              <div>
                <Label>素材標題 *</Label>
                <Input
                  value={uploadForm.title}
                  onChange={e => setUploadForm(f => ({ ...f, title: e.target.value }))}
                  placeholder="例：民法概論第一章"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>素材類型</Label>
                  <Select value={uploadForm.sourceType} onValueChange={(v: any) => setUploadForm(f => ({ ...f, sourceType: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="lecture">教材（講義/書本）</SelectItem>
                      <SelectItem value="exam">考題（歷年試題）</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>科目分類（選填）</Label>
                  <Input
                    value={uploadForm.category}
                    onChange={e => setUploadForm(f => ({ ...f, category: e.target.value }))}
                    placeholder="例：民法、會計"
                  />
                </div>
              </div>
              {uploadMode === 'file' ? (
                <div>
                  <Label>選擇 PDF 或 Word 檔案</Label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.doc,.docx"
                    onChange={handleFileSelect}
                    className="mt-1 block w-full text-sm text-muted-foreground file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-medium file:bg-primary file:text-primary-foreground hover:file:bg-primary/90 cursor-pointer"
                  />
                  {selectedFile && (
                    <p className="text-xs text-muted-foreground mt-1">已選擇：{selectedFile.name} ({(selectedFile.size / 1024 / 1024).toFixed(1)} MB)</p>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <div>
                    <Label>PDF 網址 *</Label>
                    <Input
                      value={uploadForm.fileUrl}
                      onChange={e => setUploadForm(f => ({ ...f, fileUrl: e.target.value }))}
                      placeholder="https://example.com/document.pdf"
                    />
                  </div>
                  <div>
                    <Label>檔案類型</Label>
                    <Select value={uploadForm.fileType} onValueChange={(v: any) => setUploadForm(f => ({ ...f, fileType: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pdf">PDF</SelectItem>
                        <SelectItem value="word">Word</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setShowUploadDialog(false); resetForm(); }}>取消</Button>
            <Button onClick={handleUpload} disabled={isUploading || createFromUrlMutation.isPending}>
              {(isUploading || createFromUrlMutation.isPending) && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              確認新增
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 刪除確認 */}
      <AlertDialog open={deleteId !== null} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>確認刪除</AlertDialogTitle>
            <AlertDialogDescription>刪除後無法復原，確定要刪除此素材嗎？</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleteId && deleteMutation.mutate({ id: deleteId })}>
              確認刪除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ==================== 建立題庫 Tab ====================
function CreateExamTab() {
  const utils = trpc.useUtils();
  const [form, setForm] = useState({
    title: '',
    description: '',
    category: '',
    sourceIds: [] as number[],
    questionCount: 20,
    difficulty: 'mixed' as 'easy' | 'medium' | 'hard' | 'mixed',
    pointCost: 0,
  });

  const { data: sources = [] } = trpc.aiSources.list.useQuery();
  const readySources = sources.filter((s: any) => s.status === 'ready');

  const createMutation = trpc.aiExams.create.useMutation({
    onSuccess: (data) => {
      toast.success(`題庫已建立（ID: ${data.id}），AI 正在出題中，請稍候...`);
      utils.aiExams.list.invalidate();
      setForm({ title: '', description: '', category: '', sourceIds: [], questionCount: 20, difficulty: 'mixed', pointCost: 0 });
    },
    onError: (e) => toast.error(e.message),
  });

  const toggleSource = (id: number) => {
    setForm(f => ({
      ...f,
      sourceIds: f.sourceIds.includes(id) ? f.sourceIds.filter(x => x !== id) : [...f.sourceIds, id],
    }));
  };

  const handleCreate = () => {
    if (!form.title) { toast.error('請填寫題庫標題'); return; }
    if (form.sourceIds.length === 0) { toast.error('請至少選擇一個素材'); return; }
    createMutation.mutate(form);
  };

  return (
    <div className="space-y-4 max-w-2xl">
      <div>
        <h2 className="text-lg font-semibold">建立新題庫</h2>
        <p className="text-sm text-muted-foreground">選擇素材，讓 AI 自動生成選擇題</p>
      </div>
      <div className="space-y-4">
        <div>
          <Label>題庫標題 *</Label>
          <Input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="例：民法基礎概念練習" />
        </div>
        <div>
          <Label>說明（選填）</Label>
          <Textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="題庫說明..." rows={2} />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label>科目分類（選填）</Label>
            <Input value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} placeholder="例：民法" />
          </div>
          <div>
            <Label>點數設定（0 = 免費）</Label>
            <Input type="number" min={0} max={9999} value={form.pointCost} onChange={e => setForm(f => ({ ...f, pointCost: parseInt(e.target.value) || 0 }))} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label>出題數量</Label>
            <Select value={String(form.questionCount)} onValueChange={v => setForm(f => ({ ...f, questionCount: parseInt(v) }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="10">10 題</SelectItem>
                <SelectItem value="20">20 題</SelectItem>
                <SelectItem value="30">30 題</SelectItem>
                <SelectItem value="50">50 題</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>難度</Label>
            <Select value={form.difficulty} onValueChange={(v: any) => setForm(f => ({ ...f, difficulty: v }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="easy">簡單</SelectItem>
                <SelectItem value="medium">中等</SelectItem>
                <SelectItem value="hard">困難</SelectItem>
                <SelectItem value="mixed">混合（推薦）</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div>
          <Label>選擇素材 * <span className="text-muted-foreground text-xs">（已就緒的素材才能選擇）</span></Label>
          {readySources.length === 0 ? (
            <Card className="mt-2">
              <CardContent className="py-4 text-center text-muted-foreground text-sm">
                尚無就緒的素材，請先在「素材管理」上傳並等待解析完成
              </CardContent>
            </Card>
          ) : (
            <div className="mt-2 space-y-2 max-h-48 overflow-y-auto border rounded-md p-2">
              {readySources.map((s: any) => (
                <label key={s.id} className="flex items-center gap-3 p-2 rounded hover:bg-accent cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.sourceIds.includes(s.id)}
                    onChange={() => toggleSource(s.id)}
                    className="w-4 h-4"
                  />
                  <div className="flex-1 min-w-0">
                    <span className="text-sm font-medium">{s.title}</span>
                    <span className="text-xs text-muted-foreground ml-2">
                      {s.sourceType === 'lecture' ? '教材' : '考題'} · {s.fileType.toUpperCase()}
                      {s.category && ` · ${s.category}`}
                    </span>
                  </div>
                </label>
              ))}
            </div>
          )}
          {form.sourceIds.length > 0 && (
            <p className="text-xs text-muted-foreground mt-1">已選擇 {form.sourceIds.length} 個素材</p>
          )}
        </div>
        <Button onClick={handleCreate} disabled={createMutation.isPending} className="w-full">
          {createMutation.isPending ? (
            <><Loader2 className="w-4 h-4 mr-2 animate-spin" />建立中...</>
          ) : (
            <><Brain className="w-4 h-4 mr-2" />AI 自動出題</>
          )}
        </Button>
      </div>
    </div>
  );
}

// ==================== 題庫管理 Tab ====================
function ExamsTab() {
  const utils = trpc.useUtils();
  const [selectedExamId, setSelectedExamId] = useState<number | null>(null);
  const [editExam, setEditExam] = useState<any | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [editQuestion, setEditQuestion] = useState<any | null>(null);

  const { data: exams = [], isLoading } = trpc.aiExams.list.useQuery(undefined, {
    refetchInterval: (data) => {
      const hasGenerating = (data as any)?.some?.((e: any) => e.status === 'generating');
      return hasGenerating ? 4000 : false;
    },
  });

  const { data: examDetail } = trpc.aiExams.getById.useQuery(
    { id: selectedExamId! },
    { enabled: selectedExamId !== null }
  );

  const publishMutation = trpc.aiExams.publish.useMutation({
    onSuccess: () => { toast.success('已更新發布狀態'); utils.aiExams.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const deleteMutation = trpc.aiExams.delete.useMutation({
    onSuccess: () => {
      toast.success('題庫已刪除');
      utils.aiExams.list.invalidate();
      setDeleteId(null);
      if (selectedExamId === deleteId) setSelectedExamId(null);
    },
    onError: (e) => toast.error(e.message),
  });

  const regenerateMutation = trpc.aiExams.regenerate.useMutation({
    onSuccess: () => {
      toast.success('已重新出題，請稍候...');
      utils.aiExams.list.invalidate();
      if (selectedExamId) utils.aiExams.getById.invalidate({ id: selectedExamId });
    },
    onError: (e) => toast.error(e.message),
  });

  const updateExamMutation = trpc.aiExams.update.useMutation({
    onSuccess: () => {
      toast.success('題庫已更新');
      utils.aiExams.list.invalidate();
      setEditExam(null);
    },
    onError: (e) => toast.error(e.message),
  });

  const updateQuestionMutation = trpc.aiQuestions.update.useMutation({
    onSuccess: () => {
      toast.success('題目已更新');
      if (selectedExamId) utils.aiExams.getById.invalidate({ id: selectedExamId });
      setEditQuestion(null);
    },
    onError: (e) => toast.error(e.message),
  });

  const deleteQuestionMutation = trpc.aiQuestions.delete.useMutation({
    onSuccess: () => {
      toast.success('題目已刪除');
      if (selectedExamId) utils.aiExams.getById.invalidate({ id: selectedExamId });
    },
    onError: (e) => toast.error(e.message),
  });

  const statusBadge = (status: string) => {
    const map: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
      generating: { label: 'AI 出題中', variant: 'secondary' },
      ready: { label: '就緒（未發布）', variant: 'outline' },
      published: { label: '已發布', variant: 'default' },
      archived: { label: '已封存', variant: 'secondary' },
      error: { label: '出題失敗', variant: 'destructive' },
    };
    const info = map[status] || { label: status, variant: 'outline' };
    return <Badge variant={info.variant}>{info.label}</Badge>;
  };

  const difficultyLabel = (d: string) => ({ easy: '簡單', medium: '中等', hard: '困難', mixed: '混合' }[d] || d);

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">題庫管理</h2>
      {isLoading ? (
        <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin" /></div>
      ) : exams.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-muted-foreground">
            <BookOpen className="w-12 h-12 mb-3 opacity-30" />
            <p>尚無題庫，請先在「建立題庫」頁面出題</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* 題庫列表 */}
          <div className="space-y-2">
            {exams.map((exam: any) => (
              <Card
                key={exam.id}
                className={`p-4 cursor-pointer transition-colors ${selectedExamId === exam.id ? 'border-primary bg-primary/5' : 'hover:bg-accent/50'}`}
                onClick={() => setSelectedExamId(exam.id)}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-sm">{exam.title}</span>
                      {statusBadge(exam.status)}
                    </div>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      {exam.category && <Badge variant="secondary" className="text-xs">{exam.category}</Badge>}
                      <span className="text-xs text-muted-foreground">{exam.questionCount} 題 · {difficultyLabel(exam.difficulty)}</span>
                      {exam.pointCost > 0 && <span className="text-xs text-amber-600">{exam.pointCost} 點</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0" onClick={e => e.stopPropagation()}>
                    <Button
                      variant="ghost"
                      size="sm"
                      title={exam.isPublic ? '取消發布' : '發布'}
                      onClick={() => publishMutation.mutate({ id: exam.id, isPublic: !exam.isPublic })}
                    >
                      {exam.isPublic ? <Eye className="w-4 h-4 text-green-600" /> : <EyeOff className="w-4 h-4" />}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setEditExam(exam)}>
                      <Edit className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      title="重新出題"
                      onClick={() => regenerateMutation.mutate({ id: exam.id, questionCount: exam.totalQuestions || 20, difficulty: exam.difficulty })}
                    >
                      <RefreshCw className="w-4 h-4" />
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setDeleteId(exam.id)}>
                      <Trash2 className="w-4 h-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>

          {/* 題目詳情 */}
          <div>
            {selectedExamId === null ? (
              <Card className="h-full">
                <CardContent className="flex items-center justify-center h-full py-12 text-muted-foreground text-sm">
                  點擊左側題庫查看題目
                </CardContent>
              </Card>
            ) : !examDetail ? (
              <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin" /></div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold">{examDetail.title}</h3>
                  <span className="text-sm text-muted-foreground">{examDetail.questions?.length || 0} 題</span>
                </div>
                {examDetail.status === 'generating' && (
                  <Card className="border-blue-200 bg-blue-50">
                    <CardContent className="py-3 flex items-center gap-2 text-blue-700 text-sm">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      AI 正在出題中，請稍候...
                    </CardContent>
                  </Card>
                )}
                {(examDetail.questions || []).map((q: any, idx: number) => (
                  <Card key={q.id} className="p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-xs font-bold text-muted-foreground">Q{idx + 1}</span>
                          <Badge variant="outline" className="text-xs">{difficultyLabel(q.difficulty)}</Badge>
                          {q.isEdited === 1 && <Badge variant="secondary" className="text-xs">已編輯</Badge>}
                        </div>
                        <p className="text-sm font-medium">{q.question}</p>
                        {q.options && (
                          <div className="mt-1 space-y-0.5">
                            {Object.entries(q.options as Record<string, string>).map(([k, v]) => (
                              <p key={k} className={`text-xs ${k === q.correctAnswer ? 'text-green-600 font-medium' : 'text-muted-foreground'}`}>
                                {k === q.correctAnswer ? '✓ ' : ''}{k}. {v}
                              </p>
                            ))}
                          </div>
                        )}
                        {q.explanation && (
                          <p className="text-xs text-muted-foreground mt-1 italic">解析：{q.explanation}</p>
                        )}
                      </div>
                      <div className="flex gap-1 flex-shrink-0">
                        <Button variant="ghost" size="sm" onClick={() => setEditQuestion({ ...q })}>
                          <Edit className="w-3 h-3" />
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => deleteQuestionMutation.mutate({ id: q.id })}>
                          <Trash2 className="w-3 h-3 text-destructive" />
                        </Button>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 編輯題庫 Dialog */}
      <Dialog open={editExam !== null} onOpenChange={() => setEditExam(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>編輯題庫設定</DialogTitle></DialogHeader>
          {editExam && (
            <div className="space-y-3">
              <div>
                <Label>題庫標題</Label>
                <Input value={editExam.title} onChange={e => setEditExam((f: any) => ({ ...f, title: e.target.value }))} />
              </div>
              <div>
                <Label>說明</Label>
                <Textarea value={editExam.description || ''} onChange={e => setEditExam((f: any) => ({ ...f, description: e.target.value }))} rows={2} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>科目分類</Label>
                  <Input value={editExam.category || ''} onChange={e => setEditExam((f: any) => ({ ...f, category: e.target.value }))} />
                </div>
                <div>
                  <Label>點數設定</Label>
                  <Input type="number" min={0} value={editExam.pointCost || 0} onChange={e => setEditExam((f: any) => ({ ...f, pointCost: parseInt(e.target.value) || 0 }))} />
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditExam(null)}>取消</Button>
            <Button onClick={() => editExam && updateExamMutation.mutate({ id: editExam.id, title: editExam.title, description: editExam.description, category: editExam.category, pointCost: editExam.pointCost })} disabled={updateExamMutation.isPending}>
              {updateExamMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              儲存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 編輯題目 Dialog */}
      <Dialog open={editQuestion !== null} onOpenChange={() => setEditQuestion(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>編輯題目</DialogTitle></DialogHeader>
          {editQuestion && (
            <div className="space-y-3">
              <div>
                <Label>題目</Label>
                <Textarea value={editQuestion.question} onChange={e => setEditQuestion((q: any) => ({ ...q, question: e.target.value }))} rows={3} />
              </div>
              <div className="space-y-2">
                <Label>選項</Label>
                {['A', 'B', 'C', 'D'].map(k => (
                  <div key={k} className="flex items-center gap-2">
                    <span className={`w-6 text-sm font-bold ${editQuestion.correctAnswer === k ? 'text-green-600' : ''}`}>{k}.</span>
                    <Input
                      value={(editQuestion.options as any)?.[k] || ''}
                      onChange={e => setEditQuestion((q: any) => ({ ...q, options: { ...q.options, [k]: e.target.value } }))}
                    />
                    <Button
                      variant={editQuestion.correctAnswer === k ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => setEditQuestion((q: any) => ({ ...q, correctAnswer: k }))}
                    >
                      {editQuestion.correctAnswer === k ? '✓' : '選'}
                    </Button>
                  </div>
                ))}
              </div>
              <div>
                <Label>解析</Label>
                <Textarea value={editQuestion.explanation || ''} onChange={e => setEditQuestion((q: any) => ({ ...q, explanation: e.target.value }))} rows={2} />
              </div>
              <div>
                <Label>難度</Label>
                <Select value={editQuestion.difficulty} onValueChange={v => setEditQuestion((q: any) => ({ ...q, difficulty: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="easy">簡單</SelectItem>
                    <SelectItem value="medium">中等</SelectItem>
                    <SelectItem value="hard">困難</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditQuestion(null)}>取消</Button>
            <Button
              onClick={() => editQuestion && updateQuestionMutation.mutate({
                id: editQuestion.id,
                question: editQuestion.question,
                options: editQuestion.options,
                correctAnswer: editQuestion.correctAnswer,
                explanation: editQuestion.explanation,
                difficulty: editQuestion.difficulty,
              })}
              disabled={updateQuestionMutation.isPending}
            >
              {updateQuestionMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              儲存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 刪除確認 */}
      <AlertDialog open={deleteId !== null} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>確認刪除</AlertDialogTitle>
            <AlertDialogDescription>刪除後無法復原，包含所有題目。確定要刪除此題庫嗎？</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleteId && deleteMutation.mutate({ id: deleteId })}>
              確認刪除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ==================== 主頁面 ====================
export default function AdminAiQuestionBank() {
  return (
    <div className="min-h-screen bg-background">
      <AdminNavbar />
      <div className="container mx-auto py-6 px-4">
        <div className="mb-6">
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Brain className="w-6 h-6 text-primary" />
            智能題庫管理
          </h1>
          <p className="text-muted-foreground mt-1">上傳教材，讓 AI 自動生成選擇題，供學生練習</p>
        </div>
        <Tabs defaultValue="exams">
          <TabsList className="mb-6">
            <TabsTrigger value="sources">
              <FileText className="w-4 h-4 mr-2" />素材管理
            </TabsTrigger>
            <TabsTrigger value="create">
              <Brain className="w-4 h-4 mr-2" />建立題庫
            </TabsTrigger>
            <TabsTrigger value="exams">
              <BookOpen className="w-4 h-4 mr-2" />題庫管理
            </TabsTrigger>
          </TabsList>
          <TabsContent value="sources"><SourcesTab /></TabsContent>
          <TabsContent value="create"><CreateExamTab /></TabsContent>
          <TabsContent value="exams"><ExamsTab /></TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
