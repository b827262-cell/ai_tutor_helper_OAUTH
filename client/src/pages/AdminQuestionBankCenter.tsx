/**
 * 題庫中心管理頁面
 * 功能：建立題庫集、上傳 PDF、AI 視覺辨識、審核題目、書本關聯
 */
import React, { useState, useRef, Suspense } from "react";
import { useParams, useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ArrowLeft, Plus, Upload, Eye, CheckCircle, XCircle, BookOpen, Loader2, Trash2, Link2, ChevronRight, FileText, Columns, Copy, ExternalLink } from "lucide-react";
const PdfViewer = React.lazy(() => import("@/components/PdfViewer"));
import RichTextEditor from "@/components/RichTextEditor";
import { RichTextRenderer } from "@/components/RichTextRenderer";

// =============================================
// 題庫集列表
// =============================================
function SetList({ onSelect }: { onSelect: (id: number) => void }) {
  const [, navigate] = useLocation();
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ title: "", subject: "", examYear: "", examName: "", description: "" });

  const { data: sets = [], refetch } = trpc.questionBankAdmin.listSets.useQuery({ status: "all" });

  const createMutation = trpc.questionBankAdmin.createSet.useMutation({
    onSuccess: (data) => {
      toast.success("✅ 題庫集建立成功");
      setShowCreate(false);
      setForm({ title: "", subject: "", examYear: "", examName: "", description: "" });
      refetch();
      onSelect(data.id);
    },
    onError: (e) => toast.error(`❌ 建立失敗：${e.message}`),
  });

  const deleteMutation = trpc.questionBankAdmin.deleteSet.useMutation({
    onSuccess: () => { toast.success("✅ 已刪除"); refetch(); },
    onError: (e) => toast.error(`❌ 刪除失敗：${e.message}`),
  });

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">📚 題庫中心</h1>
          <p className="text-muted-foreground text-sm mt-1">管理考古題題庫，AI 視覺辨識 PDF 選項</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => navigate("/admin/question-bank-import")}>
            <Upload className="w-4 h-4 mr-2" /> 匯入 JSON
          </Button>
          <Button onClick={() => setShowCreate(true)}>
            <Plus className="w-4 h-4 mr-2" /> 新增題庫集
          </Button>
        </div>
      </div>

      {sets.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <BookOpen className="w-12 h-12 mx-auto mb-4 opacity-40" />
          <p>尚無題庫集，請點擊「新增題庫集」開始</p>
        </div>
      ) : (
        <div className="space-y-3">
          {sets.map((s) => (
            <div
              key={s.id}
              className="border rounded-lg p-4 flex items-center justify-between hover:bg-accent/30 cursor-pointer transition-colors"
              onClick={() => onSelect(s.id)}
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-medium">{s.title}</span>
                  <Badge variant={s.status === 'published' ? 'default' : 'secondary'}>
                    {s.status === 'published' ? '已發布' : '草稿'}
                  </Badge>
                  {s.subject && <Badge variant="outline">{s.subject}</Badge>}
                  {s.examYear && <Badge variant="outline">{s.examYear} 年</Badge>}
                </div>
                <div className="text-sm text-muted-foreground mt-1 flex gap-4">
                  <span>✅ 已審核 {s.questionCount} 題</span>
                  {Number(s.pendingCount) > 0 && <span className="text-orange-500">⏳ 待審核 {s.pendingCount} 題</span>}
                  <span className="text-xs">{s.createdAt?.slice(0, 10)}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 ml-4">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (confirm(`確定刪除「${s.title}」及所有題目？`)) deleteMutation.mutate({ id: s.id });
                  }}
                >
                  <Trash2 className="w-4 h-4 text-destructive" />
                </Button>
                <ChevronRight className="w-4 h-4 text-muted-foreground" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 新增題庫集 Dialog */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent>
          <DialogHeader><DialogTitle>新增題庫集</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="text-sm font-medium">題庫名稱 *</label>
              <Input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="如：114年初等考試-會計學" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium">科目</label>
                <Input value={form.subject} onChange={e => setForm(f => ({ ...f, subject: e.target.value }))} placeholder="如：會計學" />
              </div>
              <div>
                <label className="text-sm font-medium">考試年度（民國）</label>
                <Input type="number" value={form.examYear} onChange={e => setForm(f => ({ ...f, examYear: e.target.value }))} placeholder="如：114" />
              </div>
            </div>
            <div>
              <label className="text-sm font-medium">考試名稱</label>
              <Input value={form.examName} onChange={e => setForm(f => ({ ...f, examName: e.target.value }))} placeholder="如：初等考試" />
            </div>
            <div>
              <label className="text-sm font-medium">說明</label>
              <Textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)}>取消</Button>
            <Button
              disabled={!form.title || createMutation.isPending}
              onClick={() => createMutation.mutate({
                title: form.title,
                subject: form.subject || undefined,
                examYear: form.examYear ? parseInt(form.examYear) : undefined,
                examName: form.examName || undefined,
                description: form.description || undefined,
              })}
            >
              {createMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
              建立
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// =============================================
// 解題書參考提示元件
// =============================================
function SolveBookRefHint({ bankSetId, questionNo }: { bankSetId: number; questionNo: number }) {
  const { data, isLoading } = trpc.questionBankAdmin.findSolveBookRef.useQuery(
    { bankSetId, questionNo },
    { enabled: questionNo > 0 }
  );
  if (isLoading) return (
    <div style={{ fontSize: 12, color: 'var(--muted-foreground)', padding: '6px 0', borderTop: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 6 }}>
      <span style={{ animation: 'spin 1s linear infinite', display: 'inline-block' }}>⌛</span>
      <span>正在尋找解題書參考...</span>
    </div>
  );
  if (!data) return (
    <div style={{ fontSize: 12, color: 'var(--muted-foreground)', padding: '6px 0', borderTop: '1px solid var(--border)' }}>
      📚 解析請同學自行到解題書查看
    </div>
  );
  return (
    <div style={{ fontSize: 12, padding: '8px 10px', borderTop: '1px solid var(--border)', background: '#fefce8', borderRadius: 6, color: '#92400e' }}>
      📚 解析請參考《{data.solveBookTitle}》第 {data.questionNo} 題
      {data.pdfPage ? <span style={{ marginLeft: 8, color: '#78716c' }}>(第 {data.pdfPage} 頁)</span> : null}
    </div>
  );
}

// =============================================
// 題庫集詳情（上傳 PDF + 辨識 + 審核）
// =============================================
function SetDetail({ setId, onBack }: { setId: number; onBack: () => void }) {
  const [, navigate] = useLocation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<"recognize" | "questions" | "links">("questions");
  const [uploading, setUploading] = useState(false);
  const [recognizing, setRecognizing] = useState(false);
  const [recognizeProgress, setRecognizeProgress] = useState("");
  const [pageRange, setPageRange] = useState({ start: "1", end: "5" });
  const [filterStatus, setFilterStatus] = useState<"all" | "pending" | "approved" | "rejected">("all");
  const [filterYear, setFilterYear] = useState<string>("");       // 年度篩選
  const [filterExamName, setFilterExamName] = useState<string>(""); // 考試分類篩選
  const [filterNullSource, setFilterNullSource] = useState(false);  // 只顯示 NULL sourceLabel
  const [filterQuestionType, setFilterQuestionType] = useState<string>('');  // 題型篩選
  const [filterHasTable, setFilterHasTable] = useState(false);  // 只顯示含表格題目
  const [editingQ, setEditingQ] = useState<any>(null);
  // 就地編輯 sourceLabel： key 為 questionId， value 為輸入中的文字
  const [inlineSourceLabel, setInlineSourceLabel] = useState<Record<number, string>>({});
  // 左右分割 PDF 對照編輯
  const [splitEditQ, setSplitEditQ] = useState<any>(null); // 正在分割編輯的題目
  const [splitHtml, setSplitHtml] = useState<string>(''); // 富文本 HTML 內容
  const [splitPdfPage, setSplitPdfPage] = useState<number>(1);
  const [splitPdfPageTs, setSplitPdfPageTs] = useState<number>(0);
  // 分割編輯：題型/選項/答案/解析
  const [splitQType, setSplitQType] = useState<'choice' | 'non_choice'>('choice');
  const [splitOptions, setSplitOptions] = useState<string[]>(['', '', '', '']);
  const [splitCorrectIndex, setSplitCorrectIndex] = useState<number>(0);
  const [splitExplanation, setSplitExplanation] = useState<string>('');
  const quickUpdateSourceMutation = trpc.questionBankAdmin.updateQuestion.useMutation({
    onSuccess: (_data, variables) => {
      toast.success(`✅ 已更新來源標籤`);
      refetchQ();
      // 清除該題的就地編輯狀態
      setInlineSourceLabel(prev => { const n = { ...prev }; delete n[variables.id]; return n; });
    },
    onError: (e) => toast.error(`更新失敗：${e.message}`),
  });

  const { data: setInfo, refetch: refetchSet } = trpc.questionBankAdmin.getSet.useQuery({ id: setId });
  // 取得年度/考試分類選項（從 getExamCategoriesBySet）
  const { data: categoriesData } = trpc.questionBankCenter.getExamCategoriesBySet.useQuery(
    { bankSetId: setId },
    { enabled: activeTab === 'questions' }
  );
  const availableYears = (categoriesData as any)?.years ?? [];
  // 所有考試分類（不需先選年度，直接展開所有年度的考試）
  const allExams: { examName: string; count: number }[] = availableYears.flatMap((y: any) => y.exams ?? []);
  const availableExams = filterYear
    ? (availableYears.find((y: any) => y.year === filterYear)?.exams ?? [])
    : allExams;
  const { data: questions = [], refetch: refetchQ } = trpc.questionBankAdmin.listQuestions.useQuery({
    bankSetId: setId,
    status: filterStatus,
    yearFilter: filterNullSource ? undefined : (filterExamName ? undefined : (filterYear || undefined)),
    examNameFilter: filterNullSource ? undefined : (filterExamName || undefined),  // 直接用考試分類篩選
    nullSourceLabel: filterNullSource || undefined,
    questionTypeFilter: filterQuestionType || undefined,
    hasTableFilter: filterHasTable || undefined,
  });
  const { data: bookLinks = [], refetch: refetchLinks } = trpc.questionBankAdmin.getBookLinks.useQuery({ bankSetId: setId });
  const { data: allBooks = [] } = trpc.smartBookAdmin.list.useQuery();

  // 自動讀取 PDF 總頁數
  const { data: pdfPageData, refetch: refetchPageCount } = trpc.questionBankAdmin.getPdfPageCount.useQuery(
    { pdfUrl: setInfo?.pdfUrl ?? "" },
    { enabled: !!setInfo?.pdfUrl }
  );

  const updateSetMutation = trpc.questionBankAdmin.updateSet.useMutation({
    onSuccess: () => { toast.success("✅ 已更新"); refetchSet(); },
  });

  const recognizeMutation = trpc.questionBankAdmin.recognizePage.useMutation();
  const saveQMutation = trpc.questionBankAdmin.saveRecognizedQuestions.useMutation();
  const reviewMutation = trpc.questionBankAdmin.reviewQuestion.useMutation({
    onSuccess: () => refetchQ(),
  });
  const batchReviewMutation = trpc.questionBankAdmin.batchReview.useMutation({
    onSuccess: () => { toast.success("✅ 批次審核完成"); refetchQ(); },
  });
  const updateQMutation = trpc.questionBankAdmin.updateQuestion.useMutation({
    onSuccess: () => { toast.success("✅ 已更新"); setEditingQ(null); refetchQ(); },
  });
  const deleteQMutation = trpc.questionBankAdmin.deleteQuestion.useMutation({
    onSuccess: () => { toast.success("✅ 已删除"); refetchQ(); },
  });
  const clearAllQMutation = trpc.questionBankAdmin.clearAllQuestions.useMutation({
    onSuccess: (data) => { toast.success(`✅ 已清除 ${data.deleted} 道題目`); refetchQ(); },
  });
  const setBookLinksMutation = trpc.questionBankAdmin.setBookLinks.useMutation({
    onSuccess: () => { toast.success("✅ 關聯已更新"); refetchLinks(); },
  });
  const batchClassifyMutation = trpc.questionBankAdmin.batchClassifyQuestionType.useMutation({
    onSuccess: (data) => {
      toast.success(`✅ 已判斷完成：選擇題 ${data.choiceCount} 題，非選擇題 ${data.nonChoiceCount} 題`);
      refetchQ();
    },
    onError: (e) => toast.error(`判斷失敗：${e.message}`),
  });
  const [reRecognizing, setReRecognizing] = useState(false);
  const [reRecognizeProgress, setReRecognizeProgress] = useState('');
  const batchReRecognizeMutation = trpc.questionBankAdmin.batchReRecognizeSourceLabel.useMutation({
    onSuccess: (data) => {
      toast.success(`✅ 重新辨識完成：更新 ${data.updated} 題，共 ${data.pages} 頁`);
      setReRecognizing(false);
      setReRecognizeProgress('');
      refetchQ();
    },
    onError: (e) => { toast.error(`辨識失敗：${e.message}`); setReRecognizing(false); },
  });
  const batchHideMutation = trpc.questionBankAdmin.batchHideQuestions.useMutation({
    onSuccess: (data, variables) => {
      if (variables.action === 'hide') {
        toast.success(`✅ 已隱藏 ${data.affected} 道題目`);
      } else {
        toast.success(`✅ 已取消隱藏 ${data.affected} 道題目`);
      }
      refetchQ();
    },
    onError: (e) => { toast.error(`操作失敗：${e.message}`); },
  });

  // 上傳 PDF
  async function handleUploadPdf(file: File) {
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const resp = await fetch("/api/upload-exam-pdf", { method: "POST", body: formData });
      if (!resp.ok) throw new Error(await resp.text());
      const { url, key } = await resp.json();
      await updateSetMutation.mutateAsync({ id: setId, pdfUrl: url, pdfKey: key });
      toast.success("✅ PDF 上傳成功，正在讀取總頁數...");
      // 自動讀取總頁數並填入結束頁
      try {
        const pageResult = await refetchPageCount();
        const total = pageResult.data?.totalPages;
        if (total && total > 0) {
          setPageRange({ start: "1", end: String(total) });
          toast.success(`✅ PDF 共 ${total} 頁，已自動填入頁碼範圍`);
        }
      } catch {}
      setActiveTab("recognize");
    } catch (e: any) {
      toast.error(`❌ 上傳失敗：${e.message}`);
    } finally {
      setUploading(false);
    }
  }

  // AI 視覺辨識（逐頁）
  async function handleRecognize() {
    if (!setInfo?.pdfUrl) {
      toast.error("請先上傳 PDF");
      return;
    }
    const start = parseInt(pageRange.start) || 1;
    const end = parseInt(pageRange.end) || start;
    const examName = setInfo.examName || setInfo.title;

    setRecognizing(true);
    let totalSaved = 0;
    let currentExamName: string | undefined = undefined; // 跨頁章節記憶
    const recognizeStartTime = Date.now(); // 計時開始

    for (let page = start; page <= end; page++) {
      setRecognizeProgress(`辨識第 ${page} / ${end} 頁...${currentExamName ? ` [目前章節: ${currentExamName}]` : ''}`);
      try {
        // 將 PDF URL + 頁碼傳給後端辨識，並傳入目前章節名稱
        const result = await recognizeMutation.mutateAsync({
          bankSetId: setId,
          pageImageUrl: setInfo.pdfUrl,
          page,
          examName,
          currentExamName, // 傳入上一頁偵測到的章節名稱
        });

        // 更新章節記憶：如果本頁偵測到新章節標題，更新 currentExamName
        if (result.detectedChapterTitle) {
          currentExamName = result.detectedChapterTitle;
          setRecognizeProgress(`第 ${page} 頁偵測到新章節：「${result.detectedChapterTitle}」`);
        }

        if (result.questions.length > 0) {
          await saveQMutation.mutateAsync({
            bankSetId: setId,
            page,
            pageImageUrl: setInfo.pdfUrl,
            questions: result.questions,
          });
          totalSaved += result.questions.length;
          const chapterInfo = result.detectedChapterTitle ? ` [新章節: ${result.detectedChapterTitle}]` : '';
          setRecognizeProgress(`第 ${page} 頁辨識到 ${result.questions.length} 題，累計 ${totalSaved} 題${chapterInfo}`);
        } else {
          setRecognizeProgress(`第 ${page} 頁無選擇題${result.detectedChapterTitle ? ` (新章節: ${result.detectedChapterTitle})` : ''}`);
        }
      } catch (e: any) {
        setRecognizeProgress(`第 ${page} 頁辨識失敗：${e.message}`);
      }
      // 短暫延遲避免 API 過載
      await new Promise(r => setTimeout(r, 500));
    }

    setRecognizing(false);
    const totalMs = Date.now() - recognizeStartTime;
    const totalSec = Math.round(totalMs / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    const timeStr = mins > 0 ? `${mins} 分 ${secs} 秒` : `${secs} 秒`;
    const totalPages = end - start + 1;
    const summaryMsg = `✅ 辨識完成！共辨識 ${totalPages} 頁，找到 ${totalSaved} 道題目，花費 ${timeStr}`;
    setRecognizeProgress(summaryMsg);
    refetchQ();
    toast.success(summaryMsg);
  }

  const pendingCount = questions.filter(q => q.status === 'pending').length;
  const approvedCount = questions.filter(q => q.status === 'approved').length;

  if (!setInfo) return <div className="flex items-center justify-center p-16"><Loader2 className="w-8 h-8 animate-spin" /></div>;

  // 左右分割模式：整個頁面變成左右分割
  if (splitEditQ && setInfo?.pdfUrl) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
        {/* 頂部標題列 */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 16px', borderBottom: '1px solid var(--border)', background: 'var(--card)', flexShrink: 0, gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Button variant="ghost" size="sm" onClick={() => setSplitEditQ(null)}>
              <ArrowLeft className="w-4 h-4 mr-1" />關閉 PDF
            </Button>
            <Columns style={{ width: 16, height: 16, color: '#3b82f6' }} />
            <span style={{ fontWeight: 600, fontSize: 14 }}>PDF 對照編輯</span>
            <span style={{ fontSize: 12, color: 'var(--muted-foreground)' }}>
              #{splitEditQ.questionNo}{splitEditQ.sourceLabel ? ` · ${splitEditQ.sourceLabel}` : ''}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button size="sm" variant="outline" onClick={() => setSplitEditQ(null)}>取消</Button>
            <Button
              size="sm"
              disabled={updateQMutation.isPending}
              onClick={() => {
                const updatePayload: any = {
                  id: splitEditQ.id,
                  questionHtml: splitHtml || null,
                  questionType: splitQType,
                };
                if (splitQType === 'choice') {
                  updatePayload.options = splitOptions.filter(o => o.trim());
                  updatePayload.correctIndex = splitCorrectIndex;
                }
                if (splitExplanation.trim()) {
                  updatePayload.explanation = splitExplanation;
                }
                updateQMutation.mutate(updatePayload, {
                  onSuccess: () => { toast.success('✅ 已儲存（題型、選項、解析）'); setSplitEditQ(null); refetchQ(); }
                });
              }}
            >
              {updateQMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-1" style={{ display: 'inline' }} /> : null}
              儲存
            </Button>
          </div>
        </div>
        {/* 左右分割內容 */}
        <div style={{ display: 'flex', flex: 1, overflow: 'hidden', minHeight: 0 }}>
          {/* 左側：PDF */}
          <div style={{ width: '50%', borderRight: '1px solid var(--border)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ padding: '6px 12px', borderBottom: '1px solid var(--border)', background: 'var(--muted)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
              <span style={{ fontSize: 12, color: 'var(--muted-foreground)', fontWeight: 500 }}>左側：PDF 原始題目</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => { setSplitPdfPage(p => Math.max(1, p - 1)); setSplitPdfPageTs(Date.now()); }}>← 上一頁</Button>
                <span style={{ fontSize: 12, color: 'var(--muted-foreground)' }}>第 {splitPdfPage} 頁</span>
                <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => { setSplitPdfPage(p => p + 1); setSplitPdfPageTs(Date.now()); }}>下一頁 →</Button>
              </div>
            </div>
            <div style={{ flex: 1, overflow: 'hidden' }}>
              <Suspense fallback={<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}><Loader2 className="w-6 h-6 animate-spin" /></div>}>
                <PdfViewer url={setInfo.pdfUrl} externalPage={splitPdfPage} externalPageTs={splitPdfPageTs} onPageChange={setSplitPdfPage} className="h-full" />
              </Suspense>
            </div>
          </div>
          {/* 右側：編輯區 */}
          <div style={{ width: '50%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            {/* 題型切換列 */}
            <div style={{ padding: '6px 12px', borderBottom: '1px solid var(--border)', background: 'var(--muted)', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12, color: 'var(--muted-foreground)', fontWeight: 500 }}>題型：</span>
              <button
                onClick={() => setSplitQType('choice')}
                style={{ fontSize: 12, padding: '2px 10px', borderRadius: 6, border: '1px solid', borderColor: splitQType === 'choice' ? '#3b82f6' : 'var(--border)', background: splitQType === 'choice' ? '#eff6ff' : 'transparent', color: splitQType === 'choice' ? '#1d4ed8' : 'var(--muted-foreground)', cursor: 'pointer', fontWeight: splitQType === 'choice' ? 600 : 400 }}
              >選擇題</button>
              <button
                onClick={() => setSplitQType('non_choice')}
                style={{ fontSize: 12, padding: '2px 10px', borderRadius: 6, border: '1px solid', borderColor: splitQType === 'non_choice' ? '#f97316' : 'var(--border)', background: splitQType === 'non_choice' ? '#fff7ed' : 'transparent', color: splitQType === 'non_choice' ? '#c2410c' : 'var(--muted-foreground)', cursor: 'pointer', fontWeight: splitQType === 'non_choice' ? 600 : 400 }}
              >非選擇/申論</button>
            </div>
            {/* 右側內容區 */}
            <div style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* 題幹富文本編輯器 */}
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted-foreground)', marginBottom: 4 }}>題幹（可貼圖、OCR）</div>
                <RichTextEditor key={splitEditQ?.id} content={splitHtml} onChange={setSplitHtml} placeholder="請從左側 PDF 裁切圖片貼入，或直接輸入題目內容..." />
              </div>
              {/* 選擇題：選項 + 正確答案 */}
              {splitQType === 'choice' && (
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted-foreground)', marginBottom: 6 }}>選項 A/B/C/D</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {['A', 'B', 'C', 'D'].map((label, i) => (
                      <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <input
                          type="radio"
                          name="splitCorrect"
                          checked={splitCorrectIndex === i}
                          onChange={() => setSplitCorrectIndex(i)}
                          title={`正確答案為 ${label}`}
                          style={{ accentColor: '#22c55e', width: 16, height: 16, flexShrink: 0 }}
                        />
                        <span style={{ fontSize: 13, fontWeight: 600, color: splitCorrectIndex === i ? '#16a34a' : 'var(--muted-foreground)', width: 20, flexShrink: 0 }}>{label}.</span>
                        <input
                          type="text"
                          value={splitOptions[i] || ''}
                          onChange={e => setSplitOptions(prev => { const n = [...prev]; n[i] = e.target.value; return n; })}
                          placeholder={`選項 ${label} 內容...`}
                          style={{ flex: 1, fontSize: 13, border: '1px solid', borderColor: splitCorrectIndex === i ? '#86efac' : 'var(--border)', borderRadius: 6, padding: '4px 8px', background: splitCorrectIndex === i ? '#f0fdf4' : 'var(--background)', color: 'var(--foreground)', outline: 'none' }}
                        />
                      </div>
                    ))}
                  </div>
                  <p style={{ fontSize: 11, color: 'var(--muted-foreground)', marginTop: 4 }}>點左側圓鈕選擇正確答案（綠色框）</p>
                </div>
              )}
              {/* 解析：自動尋找解題書參考 */}
              <SolveBookRefHint bankSetId={setId} questionNo={splitEditQ?.questionNo || 0} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-5xl mx-auto">
      {/* 頂部 */}
      <div className="flex items-center gap-3 mb-6">
        <Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft className="w-4 h-4 mr-1" />返回</Button>
        <div className="flex-1">
          <h1 className="text-xl font-bold">{setInfo.title}</h1>
          <div className="flex gap-2 mt-1 flex-wrap">
            <Badge variant={setInfo.status === 'published' ? 'default' : 'secondary'}>
              {setInfo.status === 'published' ? '已發布' : '草稿'}
            </Badge>
            {setInfo.subject && <Badge variant="outline">{setInfo.subject}</Badge>}
            {setInfo.examYear && <Badge variant="outline">{setInfo.examYear} 年</Badge>}
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate("/admin/question-bank-import")}
        >
          <Upload className="w-4 h-4 mr-1" /> 匯入 JSON
        </Button>
        <Button
          variant={setInfo.status === 'published' ? 'outline' : 'default'}
          size="sm"
          onClick={() => updateSetMutation.mutate({ id: setId, status: setInfo.status === 'published' ? 'draft' : 'published' })}
        >
          {setInfo.status === 'published' ? '取消發布' : '🚀 發布'}
        </Button>
      </div>

      {/* 分頁標籤 */}
      <div className="flex gap-1 mb-6 border-b">
        {[
          { key: "questions", label: `📋 題目管理 (${approvedCount}/${questions.length})` },
          { key: "recognize", label: "🤖 AI 辨識" },
          { key: "links", label: `🔗 書本關聯 (${bookLinks.length})` },
        ].map(tab => (
          <button
            key={tab.key}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${activeTab === tab.key ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
            onClick={() => setActiveTab(tab.key as any)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* AI 辨識頁 */}
      {activeTab === "recognize" && (
        <div className="space-y-6">

          {/* Google AI Studio 拆題 Prompt */}
          <div className="border rounded-lg p-4 bg-gradient-to-br from-blue-50 to-indigo-50 border-blue-200">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-medium text-blue-800">🤖 Google AI Studio 整本拆題 Prompt</h3>
              <a
                href="https://aistudio.google.com"
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 text-xs text-blue-600 hover:underline"
              >
                <ExternalLink className="w-3 h-3" /> 開啟 AI Studio
              </a>
            </div>
            <p className="text-xs text-blue-600 mb-3">
              上傳整本 PDF 到 Google AI Studio，貼上以下 Prompt，AI 會一次辨識所有選擇題並輸出 JSON，再用「匯入 JSON」功能存入題庫。
            </p>
            <div className="relative">
              <pre className="text-xs bg-white border border-blue-200 rounded-md p-3 overflow-x-auto whitespace-pre-wrap text-gray-700 leading-relaxed max-h-48 overflow-y-auto">{`你是一位專業的考試題目辨識系統。請仔細閱讀這份 PDF 中的所有選擇題，將每一道題目完整提取出來，輸出為 JSON 陣列格式。

規則：
1. 只提取選擇題（有 A B C D 選項的題目），不要提取申論題或其他題型
2. 每道題目必須包含：題號、題目內容、四個選項（A/B/C/D）、正確答案、解析（若有）
3. 題目內容和選項請完整保留原文，不要省略或修改
4. 若某頁有多道題目，全部提取；若題目跨頁，請合併為完整題目
5. 若題目包含表格或特殊符號，請盡量保留原始格式

輸出格式（JSON 陣列，直接輸出不要加說明文字）：
[
  {
    "question_number": 1,
    "question": "題目內容（完整）",
    "options": {"A": "選項一", "B": "選項二", "C": "選項三", "D": "選項四"},
    "answer": "A",
    "explanation": "解析內容（若無則填空字串）",
    "source_page": 頁碼數字
  }
]`}</pre>
              <Button
                size="sm"
                variant="outline"
                className="absolute top-2 right-2 h-7 text-xs bg-white border-blue-300 text-blue-700 hover:bg-blue-50"
                onClick={() => {
                  const prompt = `你是一位專業的考試題目辨識系統。請仔細閱讀這份 PDF 中的所有選擇題，將每一道題目完整提取出來，輸出為 JSON 陣列格式。\n\n規則：\n1. 只提取選擇題（有 A B C D 選項的題目），不要提取申論題或其他題型\n2. 每道題目必須包含：題號、題目內容、四個選項（A/B/C/D）、正確答案、解析（若有）\n3. 題目內容和選項請完整保留原文，不要省略或修改\n4. 若某頁有多道題目，全部提取；若題目跨頁，請合併為完整題目\n5. 若題目包含表格或特殊符號，請盡量保留原始格式\n\n輸出格式（JSON 陣列，直接輸出不要加說明文字）：\n[\n  {\n    "question_number": 1,\n    "question": "題目內容（完整）",\n    "options": {"A": "選項一", "B": "選項二", "C": "選項三", "D": "選項四"},\n    "answer": "A",\n    "explanation": "解析內容（若無則填空字串）",\n    "source_page": 頁碼數字\n  }\n]`;
                  navigator.clipboard.writeText(prompt).then(() => toast.success('✅ Prompt 已複製到剪貼簿！'));
                }}
              >
                <Copy className="w-3 h-3 mr-1" /> 複製 Prompt
              </Button>
            </div>
            <div className="mt-3 flex items-center gap-2 text-xs text-blue-600">
              <span className="font-medium">步驟：</span>
              <span>① 開啟 AI Studio</span>
              <span>→</span>
              <span>② 上傳 PDF</span>
              <span>→</span>
              <span>③ 貼上 Prompt 送出</span>
              <span>→</span>
              <span>④ 複製 JSON 回來用「匯入 JSON」存入題庫</span>
            </div>
          </div>

          {/* PDF 上傳 */}
          <div className="border rounded-lg p-4">
            <h3 className="font-medium mb-3">📄 PDF 來源</h3>
            {setInfo.pdfUrl ? (
              <div className="flex items-center gap-3">
                <a href={setInfo.pdfUrl} target="_blank" rel="noreferrer" className="text-primary text-sm underline truncate flex-1">
                  {setInfo.pdfUrl.split('/').pop()}
                </a>
                <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
                  <Upload className="w-4 h-4 mr-1" /> 重新上傳
                </Button>
              </div>
            ) : (
              <div
                className="border-2 border-dashed rounded-lg p-8 text-center cursor-pointer hover:bg-accent/20 transition-colors"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="w-8 h-8 mx-auto mb-2 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">點擊上傳考古題 PDF（最大 100MB）</p>
              </div>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf"
              className="hidden"
              onChange={e => e.target.files?.[0] && handleUploadPdf(e.target.files[0])}
            />
            {uploading && <div className="flex items-center gap-2 mt-2 text-sm text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" />上傳中...</div>}
          </div>

          {/* 辨識設定 */}
          <div className="border rounded-lg p-4">
            <h3 className="font-medium mb-3">🤖 AI 視覺辨識設定</h3>
            <p className="text-sm text-muted-foreground mb-4">
              AI 會直接讀取 PDF 頁面，辨識所有選擇題（含特殊符號 ✓、□、■ 等），無需 OCR 轉換。
            </p>
            {/* 已辨識頁碼提示 */}
            {questions.length > 0 && (() => {
              const recognizedPages = [...new Set(questions.map(q => q.sourcePage).filter(Boolean))].sort((a, b) => (a ?? 0) - (b ?? 0));
              if (recognizedPages.length === 0) return null;
              return (
                <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-md text-sm">
                  <span className="font-medium text-amber-700">⚠️ 已辨識頁碼：</span>
                  <span className="text-amber-600 ml-1">{recognizedPages.join('、')} 頁</span>
                  <span className="text-amber-500 ml-2">(重複辨識會自動覆蓋舊題目)</span>
                </div>
              );
            })()}
            <div className="flex items-end gap-3 flex-wrap">
              <div>
                <label className="text-sm font-medium block mb-1">起始頁</label>
                <Input
                  type="number"
                  value={pageRange.start}
                  onChange={e => setPageRange(p => ({ ...p, start: e.target.value }))}
                  className="w-24"
                  min="1"
                />
              </div>
              <div>
                <label className="text-sm font-medium block mb-1">結束頁</label>
                <Input
                  type="number"
                  value={pageRange.end}
                  onChange={e => setPageRange(p => ({ ...p, end: e.target.value }))}
                  className="w-24"
                  min="1"
                />
              </div>
              <Button
                onClick={handleRecognize}
                disabled={recognizing || !setInfo.pdfUrl}
                className="mb-0"
              >
                {recognizing ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                開始辨識
              </Button>
            </div>
            {recognizeProgress && (
              <div className={`mt-3 text-sm p-3 rounded-md ${recognizeProgress.startsWith('✅') ? 'bg-green-50 text-green-700' : 'bg-blue-50 text-blue-700'}`}>
                {recognizeProgress}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 題目管理頁 */}
      {activeTab === "questions" && (
        <div>
          <div className="flex flex-col gap-3 mb-4">
            {/* 狀態篩選 */}
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex gap-2 flex-wrap">
                {(['all', 'pending', 'approved', 'rejected'] as const).map(s => (
                  <Button
                    key={s}
                    variant={filterStatus === s ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setFilterStatus(s)}
                  >
                    {s === 'all' ? '全部' : s === 'pending' ? '待審核' : s === 'approved' ? '已通過' : '已拒絕'}
                  </Button>
                ))}
              </div>
              <div className="flex gap-2 flex-wrap">
                {pendingCount > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const pendingIds = questions.filter(q => q.status === 'pending').map(q => q.id);
                      batchReviewMutation.mutate({ ids: pendingIds, status: 'approved' });
                    }}
                  >
                    <CheckCircle className="w-4 h-4 mr-1 text-green-600" />
                    全部通過（{pendingCount}）
                  </Button>
                )}
                {questions.length > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-red-600 border-red-300 hover:bg-red-50"
                    disabled={clearAllQMutation.isPending}
                    onClick={() => {
                      if (confirm(`確定要清除所有 ${questions.length} 道題目？此操作不可復原。`)) {
                        clearAllQMutation.mutate({ bankSetId: setId });
                      }
                    }}
                  >
                    <Trash2 className="w-4 h-4 mr-1" />
                    清除所有題目（{questions.length}）
                  </Button>
                )}
              </div>
            </div>
            {/* 考試分類篩選 */}
            <div className="flex items-center gap-2 flex-wrap">
              {/* 考試分類下拉（直接顯示所有考試，不需先選年度） */}
              <select
                value={filterExamName}
                onChange={e => { setFilterExamName(e.target.value); setFilterYear(""); setFilterNullSource(false); }}
                className="border rounded-md px-3 py-1.5 text-sm bg-background text-foreground"
              >
                <option value="">— 全部考試分類 —</option>
                {availableExams.map((ex: any) => (
                  <option key={ex.examName} value={ex.examName}>{ex.examName}（{ex.count} 題）</option>
                ))}
              </select>
              {/* NULL sourceLabel 篩選 */}
              <Button
                size="sm"
                variant={filterNullSource ? 'default' : 'outline'}
                className={filterNullSource ? 'bg-orange-500 hover:bg-orange-600 text-white border-orange-500' : 'text-orange-600 border-orange-300 hover:bg-orange-50'}
                onClick={() => { setFilterNullSource(v => !v); setFilterYear(""); setFilterExamName(""); }}
              >
                ⚠️ 未分類題目
              </Button>
              {/* 批次判斷題型 */}
              <Button
                size="sm"
                variant="outline"
                className="text-violet-600 border-violet-300 hover:bg-violet-50"
                disabled={batchClassifyMutation.isPending}
                onClick={() => {
                  if (confirm(`將對所有 ${questions.length} 題題目自動判斷題型（選擇題/非選擇題），確定執行？`)) {
                    batchClassifyMutation.mutate({ bankSetId: setId });
                  }
                }}
              >
                {batchClassifyMutation.isPending ? '判斷中...' : '🧠 批次判斷題型'}
              </Button>
              {/* 批次重新辨識 sourceLabel */}
              {setInfo?.pdfUrl && (
                <Button
                  size="sm"
                  variant="outline"
                  className="text-teal-600 border-teal-300 hover:bg-teal-50"
                  disabled={reRecognizing || batchReRecognizeMutation.isPending}
                  onClick={() => {
                    if (confirm(`將用 AI 重新辨識 PDF，更新所有題目的 sourceLabel、題型、表格標記。此操作會消耗較長時間，確定執行？`)) {
                      setReRecognizing(true);
                      setReRecognizeProgress('重新辨識中...');
                      batchReRecognizeMutation.mutate({ bankSetId: setId });
                    }
                  }}
                >
                  {reRecognizing ? <><Loader2 className="w-3 h-3 animate-spin mr-1" />辨識中...</> : '🔄 重新辨識 sourceLabel'}
                </Button>
              )}
              {/* 批次隱藏申論題含表格 */}
              <Button
                size="sm"
                variant="outline"
                className="text-orange-600 border-orange-300 hover:bg-orange-50"
                disabled={batchHideMutation.isPending}
                onClick={() => {
                  if (confirm(`將批次隱藏本題庫集中所有「非選擇題且含表格」的題目（不顯示給學生），確定執行？`)) {
                    batchHideMutation.mutate({ bankSetId: setId, questionType: 'non_choice', hasTable: true, action: 'hide' });
                  }
                }}
              >
                {batchHideMutation.isPending ? <><Loader2 className="w-3 h-3 animate-spin mr-1" />處理中...</> : '🚫 隱藏申論含表格'}
              </Button>
              {/* 取消隱藏全部 */}
              <Button
                size="sm"
                variant="outline"
                className="text-gray-600 border-gray-300 hover:bg-gray-50"
                disabled={batchHideMutation.isPending}
                onClick={() => {
                  if (confirm(`將取消本題庫集所有隱藏題目，全部恢復顯示，確定執行？`)) {
                    batchHideMutation.mutate({ bankSetId: setId, action: 'show' });
                  }
                }}
              >
                {batchHideMutation.isPending ? <><Loader2 className="w-3 h-3 animate-spin mr-1" />處理中...</> : '👁️ 取消隱藏全部'}
              </Button>
              {/* 題型篩選 */}
              <select
                value={filterQuestionType}
                onChange={e => setFilterQuestionType(e.target.value)}
                className="border rounded-md px-3 py-1.5 text-sm bg-background text-foreground"
              >
                <option value="">— 全部題型 —</option>
                <option value="choice">✅ 選擇題</option>
                <option value="essay">📝 申論題</option>
                <option value="judgment">⚖️ 判斷題</option>
                <option value="non_choice">📌 其他非選擇</option>
                <option value="unknown">❓ 未判斷</option>
              </select>
              {/* 表格題篩選 */}
              <Button
                size="sm"
                variant={filterHasTable ? 'default' : 'outline'}
                className={filterHasTable ? 'bg-blue-500 hover:bg-blue-600 text-white border-blue-500' : 'text-blue-600 border-blue-300 hover:bg-blue-50'}
                onClick={() => setFilterHasTable(v => !v)}
              >
                📊 表格題
              </Button>
              {/* 清除篩選 */}
              {(filterYear || filterExamName || filterNullSource || filterQuestionType || filterHasTable) && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => { setFilterYear(""); setFilterExamName(""); setFilterNullSource(false); setFilterQuestionType(''); setFilterHasTable(false); }}
                >
                  清除篩選
                </Button>
              )}
              <span className="text-xs text-muted-foreground ml-auto">共 {questions.length} 題</span>
            </div>
          </div>

          {questions.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <p>尚無題目，請先在「AI 辨識」頁面辨識 PDF</p>
            </div>
          ) : (
            <div className="space-y-3">
              {questions.map((q, idx) => {
                const opts: string[] = Array.isArray(q.options) ? q.options : JSON.parse(q.options as any);
                const isHidden = (q as any).isHidden === 1;
                return (
                  <div key={q.id} className={`border rounded-lg p-4 ${isHidden ? 'opacity-50 bg-gray-50 border-gray-200' : ''}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-2 flex-wrap">
                          <span className="text-xs text-muted-foreground font-mono">#{q.questionNo || idx + 1}</span>
                          {q.sourceLabel && <span className="text-xs text-muted-foreground">{q.sourceLabel}</span>}
                          <Badge
                            variant={q.status === 'approved' ? 'default' : q.status === 'rejected' ? 'destructive' : 'secondary'}
                            className="text-xs"
                          >
                            {q.status === 'approved' ? '✅ 通過' : q.status === 'rejected' ? '❌ 拒絕' : '⏳ 待審'}
                          </Badge>
                          {/* 題型標記 */}
                          {q.questionType === 'choice' && <span className="text-xs px-1.5 py-0.5 rounded bg-green-100 text-green-700">選擇題</span>}
                          {q.questionType === 'essay' && <span className="text-xs px-1.5 py-0.5 rounded bg-purple-100 text-purple-700">📝 申論題</span>}
                          {q.questionType === 'judgment' && <span className="text-xs px-1.5 py-0.5 rounded bg-yellow-100 text-yellow-700">⚖️ 判斷題</span>}
                          {q.questionType === 'non_choice' && <span className="text-xs px-1.5 py-0.5 rounded bg-orange-100 text-orange-700">📌 非選擇</span>}
                          {(q.questionType === 'unknown' || !q.questionType) && <span className="text-xs px-1.5 py-0.5 rounded bg-gray-100 text-gray-500">❓ 未判斷</span>}
                          {/* 表格標記 */}
                          {q.hasTable === 1 && <span className="text-xs px-1.5 py-0.5 rounded bg-blue-100 text-blue-700">📊 含表格</span>}
                          {/* 隱藏標記 */}
                          {isHidden && <span className="text-xs px-1.5 py-0.5 rounded bg-gray-200 text-gray-600 font-medium">🚫 已隱藏</span>}
                        </div>
                        <RichTextRenderer content={q.question || ''} className="text-sm mb-2" />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                          {opts.map((opt, i) => (
                            <div
                              key={i}
                              className={`text-xs px-2 py-1 rounded ${i === q.correctIndex ? 'bg-green-100 text-green-800 font-medium' : 'bg-muted/50'}`}
                            >
                              <span className="font-medium">{['A', 'B', 'C', 'D'][i]}.</span>{' '}
                              <RichTextRenderer content={opt || ''} className="inline text-xs" />
                            </div>
                          ))}
                        </div>
                        {q.explanation && (
                          <div className="text-xs text-muted-foreground mt-2 border-t pt-2">
                            <span className="font-medium">💡 解析：</span>
                            <RichTextRenderer content={q.explanation} className="text-xs mt-1" />
                          </div>
                        )}
                        {/* 就地編輯 sourceLabel */}
                        <div className="mt-2 pt-2 border-t flex items-center gap-2">
                          <span className="text-xs text-muted-foreground shrink-0">🏷️ 來源標籤：</span>
                          <input
                            type="text"
                            className="flex-1 text-xs border border-border rounded px-2 py-1 bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary/40 min-w-0"
                            placeholder="例：114年初等考試 第5題"
                            value={inlineSourceLabel[q.id] !== undefined ? inlineSourceLabel[q.id] : (q.sourceLabel ?? '')}
                            onChange={e => setInlineSourceLabel(prev => ({ ...prev, [q.id]: e.target.value }))}
                            onKeyDown={e => {
                              if (e.key === 'Enter') {
                                const val = inlineSourceLabel[q.id] !== undefined ? inlineSourceLabel[q.id] : (q.sourceLabel ?? '');
                                quickUpdateSourceMutation.mutate({ id: q.id, sourceLabel: val || undefined });
                              }
                              if (e.key === 'Escape') {
                                setInlineSourceLabel(prev => { const n = { ...prev }; delete n[q.id]; return n; });
                              }
                            }}
                            onBlur={() => {
                              // blur 時如果有未儲存的變更，提示按 Enter 儲存
                            }}
                          />
                          {inlineSourceLabel[q.id] !== undefined && inlineSourceLabel[q.id] !== (q.sourceLabel ?? '') && (
                            <button
                              className="text-xs text-primary shrink-0 hover:underline"
                              onClick={() => quickUpdateSourceMutation.mutate({ id: q.id, sourceLabel: inlineSourceLabel[q.id] || undefined })}
                            >
                              {quickUpdateSourceMutation.isPending ? '儲存中…' : '儲存'}
                            </button>
                          )}
                          {inlineSourceLabel[q.id] === undefined && q.sourceLabel && (
                            <span className="text-xs text-green-600 shrink-0">✓ 已設定</span>
                          )}
                          {inlineSourceLabel[q.id] === undefined && !q.sourceLabel && (
                            <span className="text-xs text-amber-500 shrink-0">⚠️ 未設定</span>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-col gap-1 ml-2 shrink-0">
                        {q.status !== 'approved' && (
                          <Button size="sm" variant="ghost" onClick={() => reviewMutation.mutate({ id: q.id, status: 'approved' })}>
                            <CheckCircle className="w-4 h-4 text-green-600" />
                          </Button>
                        )}
                        {q.status !== 'rejected' && (
                          <Button size="sm" variant="ghost" onClick={() => reviewMutation.mutate({ id: q.id, status: 'rejected' })}>
                            <XCircle className="w-4 h-4 text-red-500" />
                          </Button>
                        )}
                        {/* PDF 對照編輯按鈕 */}
                        {setInfo?.pdfUrl && (
                          <Button
                            size="sm"
                            variant="ghost"
                            title="PDF 對照編輯"
                            onClick={() => {
                              const page = q.sourcePage || 1;
                              setSplitEditQ({ ...q, options: opts });
                              // 如果有儲存的富文本 HTML，使用它；否則用題幹純文字轉為 HTML
                              const existingHtml = (q as any).questionHtml;
                              if (existingHtml && existingHtml.trim()) {
                                setSplitHtml(existingHtml);
                              } else {
                                // 將題目全部資訊轉為 HTML（題幹 + 選項 + 解析）
                                const esc = (s: string) => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
                                const qLines = (q.question || '').split('\n');
                                let html = qLines.map(l => `<p>${esc(l)}</p>`).join('');
                                // 選項
                                if (opts && opts.length > 0) {
                                  html += '<p><strong>選項：</strong></p>';
                                  opts.forEach((opt: string, i: number) => {
                                    const label = ['A', 'B', 'C', 'D'][i] || String(i + 1);
                                    const isCorrect = i === q.correctIndex;
                                    html += `<p>${isCorrect ? '<strong>' : ''}${esc(label)}. ${esc(opt)}${isCorrect ? ' ✅</strong>' : ''}</p>`;
                                  });
                                }
                                // 解析
                                if (q.explanation && q.explanation.trim()) {
                                  html += '<p><strong>解析：</strong></p>';
                                  const expLines = q.explanation.split('\n');
                                  html += expLines.map(l => `<p>${esc(l)}</p>`).join('');
                                }
                                setSplitHtml(html || '<p></p>');
                              }
                              // 初始化題型/選項/答案/解析
                              const qType = (q.questionType === 'choice' || q.questionType === 'non_choice') ? q.questionType : (opts && opts.length >= 2 ? 'choice' : 'non_choice');
                              setSplitQType(qType as 'choice' | 'non_choice');
                              const paddedOpts = [...(opts || []), '', '', '', ''].slice(0, 4);
                              setSplitOptions(paddedOpts);
                              setSplitCorrectIndex(typeof q.correctIndex === 'number' ? q.correctIndex : 0);
                              setSplitExplanation(q.explanation || '');
                              setSplitPdfPage(page);
                              setSplitPdfPageTs(Date.now());
                            }}
                          >
                            <Columns className="w-4 h-4 text-blue-500" />
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" onClick={() => setEditingQ({ ...q, options: opts })}>
                          <Eye className="w-4 h-4" />
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => {
                          if (confirm('確定刪除此題？')) deleteQMutation.mutate({ id: q.id });
                        }}>
                          <Trash2 className="w-4 h-4 text-destructive" />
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

      {/* 書本關聯頁 */}
      {activeTab === "links" && (
        <div>
          <p className="text-sm text-muted-foreground mb-4">設定此題庫集關聯的書本，學生在書本的「活題練習」頁面可使用此題庫。</p>
          <div className="space-y-2">
            {bookLinks.map(link => (
              <div key={link.linkId} className="flex items-center justify-between border rounded-lg p-3">
                <span className="text-sm">{link.bookTitle || `書本 #${link.bookId}`}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const newIds = bookLinks.filter(l => l.bookId !== link.bookId).map(l => l.bookId);
                    setBookLinksMutation.mutate({ bankSetId: setId, bookIds: newIds });
                  }}
                >
                  <Trash2 className="w-4 h-4 text-destructive" />
                </Button>
              </div>
            ))}
            {/* 下拉選單新增關聯 */}
            {(() => {
              const linkedIds = new Set(bookLinks.map(l => l.bookId));
              const availableBooks = allBooks.filter((b: any) => !linkedIds.has(b.id));
              if (availableBooks.length === 0) return (
                <div className="text-center py-4 text-sm text-muted-foreground">
                  <Link2 className="w-5 h-5 mx-auto mb-1 opacity-50" />
                  <p>所有書本已關聯，或尚無可用書本</p>
                </div>
              );
              return (
                <div className="flex gap-2 items-center border rounded-lg p-3">
                  <select
                    id="link-book-select"
                    className="flex-1 border rounded-md px-3 py-2 text-sm bg-background"
                    defaultValue=""
                  >
                    <option value="" disabled>— 選擇要關聯的書本 —</option>
                    {availableBooks.map((b: any) => (
                      <option key={b.id} value={b.id}>{b.title || `書本 #${b.id}`}</option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    onClick={() => {
                      const sel = document.getElementById('link-book-select') as HTMLSelectElement;
                      const bookId = parseInt(sel.value);
                      if (!bookId) return;
                      const newIds = [...bookLinks.map((l: any) => l.bookId), bookId];
                      setBookLinksMutation.mutate({ bankSetId: setId, bookIds: newIds });
                      sel.value = '';
                    }}
                  >
                    + 新增關聯
                  </Button>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* 編輯題目 Dialog */}
      {editingQ && (
        <Dialog open={!!editingQ} onOpenChange={() => setEditingQ(null)}>
          <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
            <DialogHeader><DialogTitle>編輯題目</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div>
                <label className="text-sm font-medium">題幹</label>
                <Textarea
                  value={editingQ.question}
                  onChange={e => setEditingQ((q: any) => ({ ...q, question: e.target.value }))}
                  rows={4}
                />
              </div>
              {editingQ.options.map((opt: string, i: number) => (
                <div key={i}>
                  <label className="text-sm font-medium flex items-center gap-2">
                    選項 {['A', 'B', 'C', 'D'][i]}
                    {i === editingQ.correctIndex && <Badge className="text-xs">正確答案</Badge>}
                  </label>
                  <div className="flex gap-2">
                    <Input
                      value={opt}
                      onChange={e => setEditingQ((q: any) => {
                        const opts = [...q.options];
                        opts[i] = e.target.value;
                        return { ...q, options: opts };
                      })}
                    />
                    <Button
                      variant={i === editingQ.correctIndex ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => setEditingQ((q: any) => ({ ...q, correctIndex: i }))}
                    >
                      正確
                    </Button>
                  </div>
                </div>
              ))}
              <div>
                <label className="text-sm font-medium">解析</label>
                <Textarea
                  value={editingQ.explanation || ''}
                  onChange={e => setEditingQ((q: any) => ({ ...q, explanation: e.target.value }))}
                  rows={3}
                />
              </div>
              <div>
                <label className="text-sm font-medium">來源標籤（sourceLabel）</label>
                <p className="text-xs text-muted-foreground mb-1">格式建議：「114年初等考試 第1題」，用於年度/考試分類篩選</p>
                <Input
                  value={editingQ.sourceLabel || ''}
                  onChange={e => setEditingQ((q: any) => ({ ...q, sourceLabel: e.target.value }))}
                  placeholder="如：114年初等考試 第1題"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditingQ(null)}>取消</Button>
              <Button
                onClick={() => updateQMutation.mutate({
                  id: editingQ.id,
                  question: editingQ.question,
                  options: editingQ.options,
                  correctIndex: editingQ.correctIndex,
                  explanation: editingQ.explanation,
                  sourceLabel: editingQ.sourceLabel || undefined,
                })}
                disabled={updateQMutation.isPending}
              >
                {updateQMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                儲存
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

// =============================================
// 主頁面
// =============================================
export default function AdminQuestionBankCenter() {
  const { user } = useAuth();
  const params = useParams<{ setId?: string }>();
  const [, navigate] = useLocation();
  const [selectedSetId, setSelectedSetId] = useState<number | null>(
    params.setId ? parseInt(params.setId) : null
  );

  if (!user || user.role !== 'admin') {
    return <div className="flex items-center justify-center min-h-screen text-muted-foreground">無權限</div>;
  }

  if (selectedSetId) {
    return (
      <SetDetail
        setId={selectedSetId}
        onBack={() => {
          setSelectedSetId(null);
          navigate('/admin/question-bank-center');
        }}
      />
    );
  }

  return (
    <SetList
      onSelect={(id) => {
        setSelectedSetId(id);
        navigate(`/admin/question-bank-center/${id}`);
      }}
    />
  );
}
