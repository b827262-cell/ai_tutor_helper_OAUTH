import React, { useState, useRef, useEffect, useCallback } from "react";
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


export function BookSettingsDialog({
  book,
  open,
  onClose,
  onSaved,
}: {
  book: any;
  open: boolean;
  onClose: () => void;
  onSaved?: (updatedBook: any) => void;
}) {
  const utils = trpc.useUtils();
  const updateBook = trpc.smartBookAdmin.update.useMutation({
    onMutate: async (variables) => {
      // Optimistic update: 直接更新 tRPC cache 中的 books 列表，避免 list invalidate 後覆蓋問題
      await utils.smartBookAdmin.list.cancel();
      const previousBooks = utils.smartBookAdmin.list.getData();
      utils.smartBookAdmin.list.setData(undefined, (old) => {
        if (!old) return old;
        return old.map(b => {
          if (b.id !== variables.id) return b;
          return {
            ...b,
            ...variables,
            relatedBooks: variables.relatedBooks !== undefined ? variables.relatedBooks : b.relatedBooks,
            quickButtonConfig: variables.quickButtonConfig !== undefined ? variables.quickButtonConfig : b.quickButtonConfig,
            tabConfig: variables.tabConfig !== undefined ? variables.tabConfig : b.tabConfig,
          };
        });
      });
      return { previousBooks };
    },
    onError: (_err, _variables, context) => {
      // 失敗時回滞
      if (context?.previousBooks) utils.smartBookAdmin.list.setData(undefined, context.previousBooks);
    },
    onSuccess: (_data, variables) => {
      utils.smartBookAdmin.list.invalidate();
      // 書本 tabConfig 更新後，同步讓前台 featureToggles 快取失效，確保前台立即反映新設定
      utils.featureToggles.getTutorTabToggles.invalidate();
      toast.success("設定已儲存");
      // 先關閉對話框，再更新 settingsBook（避免 onClose 把 settingsBook 設為 null 覆蓋 onSaved 的更新）
      onClose();
      if (onSaved) {
        setTimeout(() => {
          onSaved({
            ...book,
            ...variables,
            relatedBooks: JSON.stringify(variables.relatedBooks ?? []),
            quickButtonConfig: JSON.stringify(variables.quickButtonConfig ?? {}),
            tabConfig: JSON.stringify(variables.tabConfig ?? {}),
          });
        }, 0);
      }
    },
  });

  const [title, setTitle] = useState(book?.title || "");
  const [author, setAuthor] = useState(book?.author || "");
  const [isPublic, setIsPublic] = useState(!!book?.isPublic);
  const [purchaseUrl, setPurchaseUrl] = useState(book?.purchaseUrl || "");
  const [pageOffset, setPageOffset] = useState(book?.pageOffset || 0);
  const [hasPageNumbers, setHasPageNumbers] = useState(book?.hasPageNumbers !== 0);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(book?.coverImageUrl || null);
  const [clearCover, setClearCover] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [unlockCredits, setUnlockCredits] = useState<string>(""); // 空字串 = 沖用全域預設
  const [unlockValidDays, setUnlockValidDays] = useState<string>(""); // 空字串 = 永久有效
  const [bookLanguage, setBookLanguage] = useState<"zh" | "en">((book as any)?.language || "zh");
  const [purchaseGiftCredits, setPurchaseGiftCredits] = useState<string>(String((book as any)?.purchaseGiftCredits ?? 0));
  const [contentType, setContentType] = useState<"book" | "handout">((book as any)?.contentType || "book");
  const [memberJoinUrl, setMemberJoinUrl] = useState<string>((book as any)?.memberJoinUrl || "");
  const [bookDescription, setBookDescription] = useState<string>((book as any)?.description || "");
  const [teacherBio, setTeacherBio] = useState<string>((book as any)?.teacherBio || "");
  const [mdSharedSearch, setMdSharedSearch] = useState<boolean>(!!(book as any)?.mdSharedSearch);
  const [useMdText, setUseMdText] = useState<boolean>((book as any)?.useMdText !== 0); // 預設開啟（DB 預設為 1）
  const [relatedBooks, setRelatedBooks] = useState<Array<{bookId: number; relationType: 'textbook'|'quiz'|'volume_up'|'volume_down'}>>(() => {
    const rb = (book as any)?.relatedBooks;
    try { return typeof rb === 'string' ? (JSON.parse(rb) || []) : (Array.isArray(rb) ? rb : []); } catch { return []; }
  });
  const [quickButtonConfig, setQuickButtonConfig] = useState<{showSummary?: boolean; showExample?: boolean; showChapterQuiz?: boolean; showKeywordSearch?: boolean; showSolveQuestion?: boolean; showSuggestedQuestions?: boolean; showLessonPoints?: boolean}>(() => {
    const qbc = (book as any)?.quickButtonConfig;
    try { return typeof qbc === 'string' ? (JSON.parse(qbc) || {}) : (qbc && typeof qbc === 'object' ? qbc : {}); } catch { return {}; }
  });
  const [tabConfig, setTabConfig] = useState<{showBook?: boolean; showVideo?: boolean; showQuiz?: boolean; showNote?: boolean; showHandwriting?: boolean; showPractice?: boolean}>(() => {
    const tc = (book as any)?.tabConfig;
    try { return typeof tc === 'string' ? (JSON.parse(tc) || {}) : (tc && typeof tc === 'object' ? tc : {}); } catch { return {}; }
  });
  // 智能練題子頁籤開關（從 smartBookSettings 讀取）
  const [practiceBookEnabled, setPracticeBookEnabled] = useState(true);
  const [practiceMockEnabled, setPracticeMockEnabled] = useState(true);
  const [practiceWrongbookEnabled, setPracticeWrongbookEnabled] = useState(true);
  const [practiceEssayEnabled, setPracticeEssayEnabled] = useState(true);
  const [practiceLinkedExamEnabled, setPracticeLinkedExamEnabled] = useState(true);

  // (practice state 已在上方宣告)
  // 智能筆記子功能開關
  const [noteAskTeacherEnabled, setNoteAskTeacherEnabled] = useState(true);
  // PDF 遮答案功能開關
  const [enableAnswerMask, setEnableAnswerMask] = useState(false);
  // 整理整章重點按鈕開關
  const [enableChapterSummaryBtn, setEnableChapterSummaryBtn] = useState(false);

  // ===== 自訂快捷按鈕 =====
  const [customBtnDialogOpen, setCustomBtnDialogOpen] = React.useState(false);
  const [editingCustomBtn, setEditingCustomBtn] = React.useState<any>(null);
  const [cbLabel, setCbLabel] = React.useState('');
  const [cbInputType, setCbInputType] = React.useState<'none'|'abcd'|'text'>('abcd');
  const [cbPromptTemplate, setCbPromptTemplate] = React.useState('');
  const [cbAbcdLabel, setCbAbcdLabel] = React.useState('');
  const [cbTextLabel, setCbTextLabel] = React.useState('');
  const [cbGenerating, setCbGenerating] = React.useState(false);
  const [cbEnableCache, setCbEnableCache] = React.useState(false);

  const customBtnsQuery = trpc.quickButtonsAdmin.list.useQuery(
    { bookId: book?.id ?? 0 },
    { enabled: !!book?.id }
  );
  const createCustomBtn = trpc.quickButtonsAdmin.create.useMutation({
    onSuccess: () => { customBtnsQuery.refetch(); setCustomBtnDialogOpen(false); toast.success('已新增按鈕'); }
  });
  const updateCustomBtn = trpc.quickButtonsAdmin.update.useMutation({
    onSuccess: () => { customBtnsQuery.refetch(); setCustomBtnDialogOpen(false); toast.success('已更新按鈕'); }
  });
  const deleteCustomBtn = trpc.quickButtonsAdmin.delete.useMutation({
    onSuccess: () => { customBtnsQuery.refetch(); toast.success('已刪除按鈕'); }
  });
  const generatePromptMutation = trpc.quickButtonsAdmin.generatePrompt.useMutation();
  const applyToBooksMutation = trpc.quickButtonsAdmin.applyToBooks.useMutation({
    onSuccess: (data) => { toast.success(`已對 ${data.copiedTo} 本書新增 ${data.totalAdded} 個按鈕（重複的已跳過）`); setApplyBooksDialogOpen(false); setSelectedApplyBookIds([]); },
    onError: (e) => toast.error('套用失敗：' + e.message),
  });
  const [applyBooksDialogOpen, setApplyBooksDialogOpen] = useState(false);
  const [selectedApplyBookIds, setSelectedApplyBookIds] = useState<number[]>([]);
  // 取得所有書本列表（用於選擇套用目標）
  const allBooksQuery = trpc.smartBookAdmin.list.useQuery(undefined, { enabled: applyBooksDialogOpen });

  function openNewCustomBtn() {
    setEditingCustomBtn(null);
    setCbLabel('');
    setCbInputType('abcd');
    setCbPromptTemplate('');
    setCbAbcdLabel('請選擇正確答案並輸入題號');
    setCbTextLabel('');
    setCbEnableCache(false);
    setCustomBtnDialogOpen(true);
  }
  function openEditCustomBtn(btn: any) {
    setEditingCustomBtn(btn);
    setCbLabel(btn.label);
    setCbInputType(btn.inputType);
    setCbPromptTemplate(btn.promptTemplate);
    setCbAbcdLabel(btn.abcdLabel || '');
    setCbTextLabel(btn.textLabel || '');
    setCbEnableCache(btn.enableCache === 1);
    setCustomBtnDialogOpen(true);
  }
  async function handleGeneratePrompt() {
    if (!cbLabel) return;
    setCbGenerating(true);
    try {
      const res = await generatePromptMutation.mutateAsync({ label: cbLabel, inputType: cbInputType });
      setCbPromptTemplate(res.promptTemplate);
    } catch { toast.error('AI 生成失敗'); }
    finally { setCbGenerating(false); }
  }
  async function handleSaveCustomBtn() {
    if (!cbLabel || !cbPromptTemplate) { toast.error('請填寫按鈕文字和 prompt 模板'); return; }
    if (editingCustomBtn) {
      await updateCustomBtn.mutateAsync({ id: editingCustomBtn.id, label: cbLabel, inputType: cbInputType, promptTemplate: cbPromptTemplate, abcdLabel: cbAbcdLabel || null, textLabel: cbTextLabel || null, enableCache: cbEnableCache });
    } else {
      await createCustomBtn.mutateAsync({ bookId: book!.id, label: cbLabel, inputType: cbInputType, promptTemplate: cbPromptTemplate, abcdLabel: cbAbcdLabel || null, textLabel: cbTextLabel || null, enableCache: cbEnableCache });
    }
  }

  // 讀取書本點數設定
  const settingsQuery = trpc.smartBookLearningAdmin.getSettings.useQuery(
    { bookId: book?.id },
    { enabled: !!book?.id }
  );
  const updateSettingsMutation = trpc.smartBookLearningAdmin.updateSettings.useMutation();

  useEffect(() => {
    if (book) {
      setTitle(book.title || "");
      setAuthor(book.author || "");
      setIsPublic(!!book.isPublic);
      setPurchaseUrl(book.purchaseUrl || "");
      setPageOffset(book.pageOffset || 0);
      setHasPageNumbers(book.hasPageNumbers !== 0);
      setCoverPreview(book.coverImageUrl || null);
      setCoverFile(null);
      setClearCover(false);
      setBookLanguage((book as any).language || "zh");
      setPurchaseGiftCredits(String((book as any)?.purchaseGiftCredits ?? 0));
      setContentType((book as any)?.contentType || "book");
      setMemberJoinUrl((book as any)?.memberJoinUrl || "");
      setBookDescription((book as any)?.description || "");
      setTeacherBio((book as any)?.teacherBio || "");
      setMdSharedSearch(!!(book as any)?.mdSharedSearch);
      setUseMdText((book as any)?.useMdText !== 0);
      // 支援兩種格式：字串（從 DB）和陣列/物件（從 optimistic update）
      const rb = (book as any)?.relatedBooks;
      try { setRelatedBooks(typeof rb === 'string' ? (JSON.parse(rb) || []) : (Array.isArray(rb) ? rb : [])); } catch { setRelatedBooks([]); }
      const qbc = (book as any)?.quickButtonConfig;
      try { setQuickButtonConfig(typeof qbc === 'string' ? (JSON.parse(qbc) || {}) : (qbc && typeof qbc === 'object' ? qbc : {})); } catch { setQuickButtonConfig({}); }
      const tc = (book as any)?.tabConfig;
      try { setTabConfig(typeof tc === 'string' ? (JSON.parse(tc) || {}) : (tc && typeof tc === 'object' ? tc : {})); } catch { setTabConfig({}); }
    }
  }, [book]);

  useEffect(() => {
    if (settingsQuery.data) {
      const s = settingsQuery.data as any;
      const uc = s.unlockCredits;
      setUnlockCredits(uc !== null && uc !== undefined ? String(uc) : "");
      const uvd = s.unlockValidDays;
      setUnlockValidDays(uvd !== null && uvd !== undefined ? String(uvd) : "");
      // 初始化練題子頁籤開關（預設全開）
      setPracticeBookEnabled(s.practiceBookEnabled !== 0);
      setPracticeMockEnabled(s.practiceMockEnabled !== 0);
      setPracticeWrongbookEnabled(s.practiceWrongbookEnabled !== 0);
      setPracticeEssayEnabled(s.essayEnabled !== 0);
      setPracticeLinkedExamEnabled(s.practiceLinkedExamEnabled !== 0);
      setNoteAskTeacherEnabled(s.noteAskTeacherEnabled !== 0);
      setEnableAnswerMask(s.enableAnswerMask !== 0);
      setEnableChapterSummaryBtn(s.enableChapterSummaryBtn !== 0);
    }
  }, [settingsQuery.data]);

  const handleCoverChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCoverFile(file);
    try {
      const compressed = await compressImage(file, 1920, 0.8);
      setCoverPreview(compressed);
    } catch {
      const reader = new FileReader();
      reader.onload = (ev) => setCoverPreview(ev.target?.result as string);
      reader.readAsDataURL(file);
    }
  };

  const handleSave = async () => {
    // book.id 必須存在
    if (!book?.id) {
      toast.error("書本資料異常，請重新打開設定。");
      return;
    }
    // 作者必填驗證
    if (!author.trim()) {
      toast.error("請填入作者名稱！AI 問答時需要此資訊才能正確介紹本書作者。");
      return;
    }
    setUploadingCover(true);
    try {
      let coverBase64: string | undefined;
      let coverFileName: string | undefined;
      if (coverFile) {
        const buffer = await coverFile.arrayBuffer();
        coverBase64 = btoa(new Uint8Array(buffer).reduce((d, b) => d + String.fromCharCode(b), ""));
        coverFileName = coverFile.name;
      }
      // 同時更新書本點數設定
      const unlockCreditsNum = unlockCredits.trim() === "" ? null : parseInt(unlockCredits);
      const unlockValidDaysNum = unlockValidDays.trim() === "" ? null : parseInt(unlockValidDays);
      const settingsPayload: any = { bookId: book.id };
      if (unlockCreditsNum !== null && !isNaN(unlockCreditsNum)) settingsPayload.unlockCredits = unlockCreditsNum;
      else settingsPayload.unlockCredits = null;
      if (unlockValidDaysNum !== null && !isNaN(unlockValidDaysNum)) settingsPayload.unlockValidDays = unlockValidDaysNum;
      else settingsPayload.unlockValidDays = null;
      // 練題子頁籤開關
      settingsPayload.practiceBookEnabled = practiceBookEnabled;
      settingsPayload.practiceMockEnabled = practiceMockEnabled;
      settingsPayload.practiceWrongbookEnabled = practiceWrongbookEnabled;
      settingsPayload.essayEnabled = practiceEssayEnabled;
      settingsPayload.practiceLinkedExamEnabled = practiceLinkedExamEnabled;
      settingsPayload.noteAskTeacherEnabled = noteAskTeacherEnabled;
      settingsPayload.enableAnswerMask = enableAnswerMask;
      settingsPayload.enableChapterSummaryBtn = enableChapterSummaryBtn;
      updateSettingsMutation.mutate(settingsPayload);
      updateBook.mutate({
        id: book.id,
        title: title.trim() || undefined,
        author: author.trim() || undefined,
        isPublic,
        purchaseUrl,
        pageOffset,
        hasPageNumbers,
        coverBase64,
        coverFileName,
        clearCover: clearCover && !coverFile ? true : undefined,
        language: bookLanguage,
        purchaseGiftCredits: parseInt(purchaseGiftCredits) || 0,
        contentType,
        memberJoinUrl: memberJoinUrl.trim() || undefined,
        description: bookDescription.trim() || undefined,
        teacherBio: teacherBio.trim() || undefined,
        mdSharedSearch,
        useMdText,
        relatedBooks,
        quickButtonConfig,
        tabConfig,
      });
    } finally {
      setUploadingCover(false);
    }
  };

  return (
    <>
    <Dialog open={open} onOpenChange={(v) => { if (!v && !customBtnDialogOpen) onClose(); }}>
      <DialogContent className="max-w-md max-h-[90vh] flex flex-col">
        <DialogHeader className="shrink-0">
          <DialogTitle>書本設定 — {book?.title}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2 overflow-y-auto flex-1 pr-1">
          {/* 書名 */}
          <div className="space-y-1">
            <label className="text-sm font-medium text-gray-700">書名</label>
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
              placeholder="輸入書名"
            />
          </div>
          {/* 作者名 */}
          <div className="space-y-1">
            <label className="text-sm font-medium text-gray-700">作者名 <span className="text-red-500">*</span></label>
            <input
              type="text"
              value={author}
              onChange={e => setAuthor(e.target.value)}
              className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 ${!author.trim() ? 'border-red-300 bg-red-50' : ''}`}
              placeholder="輸入作者名（必填，AI 問答會介紹此作者）"
            />
            {!author.trim() && <p className="text-xs text-red-500 mt-1">❗ 作者名為必填欄位，空白時 AI 可能回答錯誤的作者名稱</p>}
          </div>
          {/* 公開開關 */}
          <div className="flex items-center justify-between">
            <div>
              <p className="font-medium text-sm">公開書本</p>
              <p className="text-xs text-gray-500">開啟後學生可在智能書本頁面看到此書</p>
            </div>
            <Switch checked={isPublic} onCheckedChange={setIsPublic} />
          </div>



          {/* 封面圖片 */}
          <div>
            <Label className="text-sm font-medium">封面圖片</Label>
            <div className="mt-2 flex items-start gap-3">
              {/* 預覽 */}
              <div className="w-20 h-28 bg-gray-100 rounded-lg overflow-hidden flex items-center justify-center border border-gray-200 flex-shrink-0">
                {coverPreview ? (
                  <img src={coverPreview} alt="封面預覽" className="w-full h-full object-cover" />
                ) : (
                  <BookOpen className="w-8 h-8 text-gray-300" />
                )}
              </div>
              <div className="flex flex-col gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="text-xs"
                  onClick={() => document.getElementById(`settings-cover-${book?.id}`)?.click()}
                >
                  <Upload className="w-3 h-3 mr-1" />
                  {coverFile ? "更換圖片" : "上傳封面"}
                </Button>
                {coverPreview && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-xs text-red-500"
                    onClick={() => { setCoverFile(null); setCoverPreview(null); setClearCover(true); }}
                  >
                    移除封面
                  </Button>
                )}
                {coverFile && (
                  <p className="text-xs text-gray-500 truncate max-w-[140px]">{coverFile.name}</p>
                )}
                <input
                  id={`settings-cover-${book?.id}`}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleCoverChange}
                />
              </div>
            </div>
          </div>

          {/* 是否有頁碼 */}
          <div className="flex items-center justify-between">
            <div>
              <p className="font-medium text-sm">書本有印刷頁碼</p>
              <p className="text-xs text-gray-500">關閉則 AI 改用「請翻到『章節名稱』」引導學生翻書</p>
            </div>
            <Switch checked={hasPageNumbers} onCheckedChange={setHasPageNumbers} />
          </div>

          {/* 頁碼偏移 */}
          <div>
            <Label className="text-sm font-medium">MD 頁碼校正（pageOffset）</Label>
            <div className="flex items-center gap-2 mt-1">
              <Input
                type="number"
                value={pageOffset}
                onChange={e => setPageOffset(parseInt(e.target.value) || 0)}
                className="w-24 text-sm"
                min={-50}
                max={50}
              />
              <span className="text-xs text-gray-500">頁（支援正負數）</span>
            </div>
            <p className="text-xs text-gray-400 mt-1">
              設定方式：PDF 第 N 頁對應 MD 第（N - 偏移値）頁。
              例：PDF 第 31 頁對應 page_0030.md → 設為 +1；
              PDF 第 1 頁對應 page_0002.md → 設為 -1
            </p>
          </div>

          {/* 內容類型 */}
          <div>
            <Label className="text-sm font-medium">內容類型</Label>
            <div className="flex gap-2 mt-1">
              <button
                type="button"
                onClick={() => setContentType("book")}
                className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${
                  contentType === "book"
                    ? "bg-blue-600 text-white border-blue-600"
                    : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                }`}
              >
                📚 書本
              </button>
              <button
                type="button"
                onClick={() => setContentType("handout")}
                className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${
                  contentType === "handout"
                    ? "bg-purple-600 text-white border-purple-600"
                    : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                }`}
              >
                📋 講義
              </button>
            </div>
            <p className="text-xs text-gray-400 mt-1">
              {contentType === "book" ? "書本：學生需輸入購書憑證才能使用" : "講義：學生需輸入學員編號才能使用"}
            </p>
          </div>

          {/* 書本語言 */}
          <div>
            <Label className="text-sm font-medium">書本語言</Label>
            <div className="flex gap-2 mt-1">
              <button
                type="button"
                onClick={() => setBookLanguage("zh")}
                className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${
                  bookLanguage === "zh"
                    ? "bg-blue-600 text-white border-blue-600"
                    : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                }`}
              >
                🇨🇳 中文書本
              </button>
              <button
                type="button"
                onClick={() => setBookLanguage("en")}
                className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${
                  bookLanguage === "en"
                    ? "bg-green-600 text-white border-green-600"
                    : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                }`}
              >
                🇺🇸 英文書本
              </button>
            </div>
            {bookLanguage === "en" && (
              <p className="text-xs text-green-600 mt-1">✅ AI 將用中文講解英文單字，並以英文語音朜讀例句</p>
            )}
          </div>

          {/* 購書憑證贈點數 */}
          <div>
            <Label className="text-sm font-medium">購書憑證贈點數</Label>
            <div className="flex items-center gap-2 mt-1">
              <Input
                type="number"
                min="0"
                max="9999"
                value={purchaseGiftCredits}
                onChange={e => setPurchaseGiftCredits(e.target.value)}
                placeholder="0"
                className="w-40 text-sm"
              />
              <span className="text-xs text-gray-500">點</span>
            </div>
            <p className="text-xs text-gray-400 mt-1">學生輸入購書憑證後贈送的點數（設為 0 則不贈點，每人每本只能兌換一次）</p>
          </div>

          {/* 購書連結（書本用） */}
          {contentType === "book" && (
          <div>
            <Label className="text-sm font-medium">購書連結</Label>
            <Input
              value={purchaseUrl}
              onChange={e => setPurchaseUrl(e.target.value)}
              placeholder="https://..."
              className="mt-1 text-sm"
            />
            <p className="text-xs text-gray-500 mt-1">提供給學生的購書連結（可不填）</p>
          </div>
          )}

          {/* 加入會員連結（講義用） */}
          {contentType === "handout" && (
          <div>
            <Label className="text-sm font-medium">加入會員連結</Label>
            <Input
              value={memberJoinUrl}
              onChange={e => setMemberJoinUrl(e.target.value)}
              placeholder="https://..."
              className="mt-1 text-sm"
            />
            <p className="text-xs text-gray-500 mt-1">學生點擊後可前往加入公司會員系統取得學員編號（可不填）</p>
          </div>
          )}

          {/* 書本介紹 */}
          <div>
            <Label className="text-sm font-medium">📚 書本介紹</Label>
            <Textarea
              value={bookDescription}
              onChange={e => setBookDescription(e.target.value)}
              placeholder="輸入書本簡介，供學生了解書本內容范圍..."
              className="mt-1 text-sm"
              rows={3}
            />
            <p className="text-xs text-gray-500 mt-1">AI 問答會參考此介紹，可不填</p>
          </div>

          {/* 老師介紹 */}
          <div>
            <Label className="text-sm font-medium">👨‍🏫 老師介紹</Label>
            <Textarea
              value={teacherBio}
              onChange={e => setTeacherBio(e.target.value)}
              placeholder="輸入老師簡介，供 AI 問答時使用（如：學歷、經歷、專長領域）..."
              className="mt-1 text-sm"
              rows={3}
            />
            <p className="text-xs text-gray-500 mt-1">當學生詢問「老師是誰」時，AI 會引用此介紹回答</p>
          </div>

          {/* 關聯書本設定 */}
          <div className="rounded-lg border border-orange-100 bg-orange-50 px-4 py-3 space-y-3">
            <div>
              <Label className="text-sm font-medium text-orange-900">🔗 關聯書本</Label>
              <p className="text-xs text-orange-600 mt-0.5">AI 解析時會自動引用關聯書本的對應章節內容作為參考</p>
            </div>
            {relatedBooks.map((rb, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <select
                  value={rb.relationType}
                  onChange={e => {
                    const updated = [...relatedBooks];
                    updated[idx] = { ...rb, relationType: e.target.value as any };
                    setRelatedBooks(updated);
                  }}
                  className="border rounded px-2 py-1 text-xs bg-white"
                >
                  <option value="textbook">📚 參考教科書</option>
                  <option value="quiz">📝 配套題庫</option>
                  <option value="volume_up">📖 上冊</option>
                  <option value="volume_down">📖 下冊</option>
                </select>
                <select
                  value={rb.bookId}
                  onChange={e => {
                    const updated = [...relatedBooks];
                    updated[idx] = { ...rb, bookId: Number(e.target.value) };
                    setRelatedBooks(updated);
                  }}
                  className="flex-1 border rounded px-2 py-1 text-xs bg-white"
                >
                  <option value={0}>— 選擇書本 —</option>
                  {(window as any).__adminBooksList?.filter((b2: any) => b2.id !== book?.id).map((b2: any) => (
                    <option key={b2.id} value={b2.id}>{b2.title}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setRelatedBooks(relatedBooks.filter((_, i) => i !== idx))}
                  className="text-red-400 hover:text-red-600 text-xs px-1"
                >✕</button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setRelatedBooks([...relatedBooks, { bookId: 0, relationType: 'textbook' }])}
              className="text-xs text-orange-700 hover:text-orange-900 border border-orange-300 rounded px-2 py-1 bg-white"
            >+ 新增關聯書本</button>
          </div>

          {/* 快捷按鈕開關設定 */}
          <div className="rounded-lg border border-purple-100 bg-purple-50 px-4 py-3 space-y-2">
            <Label className="text-sm font-medium text-purple-900">⚡ 快捷按鈕設定</Label>
            <p className="text-xs text-purple-600">選擇要顯示給學生看到的快捷按鈕</p>
            {[
              { key: 'showLessonPoints', label: '🧠 知識點整理（右側面板）', defaultOn: true },
              { key: 'showSuggestedQuestions', label: '✨ 智能推薦問題（AI 問答面板）', defaultOn: true },
              { key: 'showSummary', label: '📝 整理這頁重點', defaultOn: true },
              { key: 'showExample', label: '💡 用例子解釋', defaultOn: true },
              { key: 'showChapterQuiz', label: '📚 本章有考題？', defaultOn: true },
              { key: 'showKeywordSearch', label: '🔍 關鍵字找考題', defaultOn: true },
              { key: 'showSolveQuestion', label: '🧩 解析第＿題', defaultOn: false },
            ].map(({ key, label, defaultOn }) => (
              <div key={key} className="flex items-center justify-between">
                <span className="text-sm text-purple-800">{label}</span>
                <Switch
                  checked={quickButtonConfig[key as keyof typeof quickButtonConfig] ?? defaultOn}
                  onCheckedChange={v => setQuickButtonConfig(prev => ({ ...prev, [key]: v }))}
                />
              </div>
            ))}
          </div>

          {/* 自訂快捷按鈕管理 */}
          <div className="rounded-lg border border-indigo-100 bg-indigo-50 px-4 py-3 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-sm font-medium text-indigo-900">✨ 自訂快捷按鈕</Label>
                <p className="text-xs text-indigo-600">新增學生按下後可互動填空的快捷按鈕</p>
              </div>
              <div className="flex gap-1">
                {(customBtnsQuery.data ?? []).length > 0 && (
                  <Button size="sm" variant="outline" className="text-purple-700 border-purple-300 bg-white hover:bg-purple-100 text-xs" onClick={() => setApplyBooksDialogOpen(true)}>
                    <Copy className="w-3 h-3 mr-1" />套用到其他書
                  </Button>
                )}
                <Button size="sm" variant="outline" className="text-indigo-700 border-indigo-300 bg-white hover:bg-indigo-100" onClick={openNewCustomBtn}>
                  <Plus className="w-3 h-3 mr-1" />新增
                </Button>
              </div>
            </div>
            {customBtnsQuery.isLoading && <p className="text-xs text-indigo-400">載入中...</p>}
            {(customBtnsQuery.data ?? []).length === 0 && !customBtnsQuery.isLoading && (
              <p className="text-xs text-indigo-400">尚未設定自訂按鈕</p>
            )}
            {(customBtnsQuery.data ?? []).map((btn: any) => (
              <div key={btn.id} className="flex items-center justify-between bg-white rounded-lg px-3 py-2 border border-indigo-100">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-medium text-indigo-800 truncate">{btn.label}</span>
                  <span className="text-xs text-indigo-400">{btn.inputType === 'abcd' ? '🗒 選項+題號' : btn.inputType === 'text' ? '✏️ 文字輸入' : '⚡ 直接發送'}</span>
                  {btn.inputType === 'none' && btn.enableCache === 1 && <span className="text-xs text-indigo-600 bg-indigo-100 px-1 rounded">💾 快取</span>}
                  {btn.isEnabled === 0 && <span className="text-xs text-gray-400">（已停用）</span>}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-gray-400">排序</span>
                    <input
                      type="number"
                      min={0}
                      max={999}
                      defaultValue={btn.sortOrder ?? 0}
                      onBlur={e => {
                        const val = parseInt(e.target.value, 10);
                        if (!isNaN(val) && val !== btn.sortOrder) {
                          updateCustomBtn.mutate({ id: btn.id, sortOrder: val });
                        }
                      }}
                      className="w-12 text-xs text-center border border-indigo-200 rounded px-1 py-0.5 focus:outline-none focus:ring-1 focus:ring-indigo-400"
                    />
                  </div>
                  <Switch
                    checked={btn.isEnabled !== 0}
                    onCheckedChange={v => updateCustomBtn.mutate({ id: btn.id, isEnabled: v })}
                    className="scale-75 origin-right"
                  />
                  <button type="button" className="text-indigo-500 hover:text-indigo-700 p-1" onClick={() => openEditCustomBtn(btn)}>
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" className="text-red-400 hover:text-red-600 p-1" onClick={() => { if (confirm('確定刪除這個按鈕？')) deleteCustomBtn.mutate({ id: btn.id }); }}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* 功能頁簽開關設定 */}
          <div className="rounded-lg border border-green-100 bg-green-50 px-4 py-3 space-y-2">
            <Label className="text-sm font-medium text-green-900">📱 功能頁籤設定</Label>
            <p className="text-xs text-green-600">選擇要顯示給學生的功能頁籤（隔藏未使用的功能）</p>
            {[
              { key: 'showBook', label: '📔 智能書本', defaultOn: true },
              { key: 'showVideo', label: '🎥 智能影音', defaultOn: true },
              { key: 'showQuiz', label: '🏆 智能題庫', defaultOn: true },
              { key: 'showNote', label: '📓 智能筆記', defaultOn: true },
              { key: 'showHandwriting', label: '✏️ 智能手稿', defaultOn: true },
              { key: 'showPractice', label: '🎯 智能練題', defaultOn: true },
            ].map(({ key, label, defaultOn }) => (
              <div key={key}>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-green-800">{label}</span>
                  <Switch
                    checked={tabConfig[key as keyof typeof tabConfig] ?? defaultOn}
                    onCheckedChange={v => setTabConfig(prev => ({ ...prev, [key]: v }))}
                  />
                </div>
                {/* 智能筆記子功能開關 */}
                {key === 'showNote' && (tabConfig['showNote'] ?? true) && (
                  <div className="ml-4 mt-1 space-y-1 border-l-2 border-green-200 pl-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <span className="text-xs text-green-700">💬 自由提問 / 圖片提問</span>
                        <p className="text-[11px] text-green-600 mt-0.5">關閉後學生只能使用預生成內容按鈕，不能自行輸入問題或上傳圖片</p>
                      </div>
                      <Switch
                        checked={noteAskTeacherEnabled}
                        onCheckedChange={setNoteAskTeacherEnabled}
                        className="scale-75 origin-right"
                      />
                    </div>
                  </div>
                )}
                {/* 智能練題子頁籤開關 */}
                {key === 'showPractice' && (tabConfig['showPractice'] ?? true) && (
                  <div className="ml-4 mt-1 space-y-1 border-l-2 border-green-200 pl-3">
                    {[
                      { label: '📚 書本練題', value: practiceBookEnabled, setter: setPracticeBookEnabled },
                      { label: '⏱️ 模擬考', value: practiceMockEnabled, setter: setPracticeMockEnabled },
                      { label: '📌 我的错題本', value: practiceWrongbookEnabled, setter: setPracticeWrongbookEnabled },
                      { label: '✍️ 申論題', value: practiceEssayEnabled, setter: setPracticeEssayEnabled },
                      { label: '🗂️ 考古題練習', value: practiceLinkedExamEnabled, setter: setPracticeLinkedExamEnabled },
                    ].map(({ label, value, setter }) => (
                      <div key={label} className="flex items-center justify-between">
                        <span className="text-xs text-green-700">{label}</span>
                        <Switch
                          checked={value}
                          onCheckedChange={setter}
                          className="scale-75 origin-right"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* PDF 遮答案 + 整理整章重點按鈕 */}
          <div className="rounded-lg border border-orange-100 bg-orange-50 px-4 py-3 space-y-2">
            <Label className="text-sm font-medium text-orange-900">📚 PDF 學習功能</Label>
            <div className="flex items-center justify-between">
              <div>
                <span className="text-sm text-orange-800">🚫 遮答案功能</span>
                <p className="text-xs text-orange-600 mt-0.5">開啟後學生可在 PDF 上框選要遮住的答案區域，每頁獨立記憶</p>
              </div>
              <Switch checked={enableAnswerMask} onCheckedChange={setEnableAnswerMask} />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <span className="text-sm text-orange-800">📝 整理整章重點按鈕</span>
                <p className="text-xs text-orange-600 mt-0.5">開啟後學生可在筆記頁點擊「整理整章重點」，展開/收合章節重點整理</p>
              </div>
              <Switch checked={enableChapterSummaryBtn} onCheckedChange={setEnableChapterSummaryBtn} />
            </div>
          </div>

          {/* MD 共用搜尋 */}
          <div className="flex items-center justify-between rounded-lg border border-blue-100 bg-blue-50 px-4 py-3">
            <div>
              <Label className="text-sm font-medium text-blue-900">🔍 MD 共用搜尋</Label>
              <p className="text-xs text-blue-600 mt-0.5">開啟後，六位 AI 助教（親切、嚴格、幽默學長姐）回答問題時，都可搜尋此書的 MD 建庫內容</p>
            </div>
            <Switch checked={mdSharedSearch} onCheckedChange={setMdSharedSearch} />
          </div>

          {/* MD 模式開關 */}
          <div className="flex items-center justify-between rounded-lg border border-green-100 bg-green-50 px-4 py-3">
            <div>
              <Label className="text-sm font-medium text-green-900">📝 MD 模式（擷取本頁文字）</Label>
              <p className="text-xs text-green-700 mt-0.5">
                {useMdText
                  ? '✅ 開啟中：優先用 MD 全文切割（免費、即時），若 MD 為空才改用 AI 視覺辨識'
                  : '❌ 關閉中：直接用 AI 視覺辨識 PDF（適用於 MD 有問題的書本）'
                }
              </p>
            </div>
            <Switch checked={useMdText} onCheckedChange={setUseMdText} />
          </div>

          {/* 首次解鎖贈點數 */}
          <div>
            <Label className="text-sm font-medium">首次解鎖贈點數</Label>
            <div className="flex items-center gap-2 mt-1">
              <Input
                type="number"
                min="0"
                max="9999"
                value={unlockCredits}
                onChange={e => setUnlockCredits(e.target.value)}
                placeholder="留空 = 沿用全域預設"
                className="w-40 text-sm"
              />
              <span className="text-xs text-gray-500">點</span>
            </div>
            <p className="text-xs text-gray-400 mt-1">學生首次進入此書時自動贈送。留空表示沖用系統全域預設（50 點），設為 0 則不贈點</p>
          </div>
          {/* 贈點有效天數 */}
          <div>
            <Label className="text-sm font-medium">贈點有效天數</Label>
            <div className="flex items-center gap-2 mt-1">
              <Input
                type="number"
                min="0"
                max="365"
                value={unlockValidDays}
                onChange={e => setUnlockValidDays(e.target.value)}
                placeholder="留空 = 永久有效"
                className="w-40 text-sm"
              />
              <span className="text-xs text-gray-500">天</span>
            </div>
            <p className="text-xs text-gray-400 mt-1">贈點從首次解鎖起算，超過有效天數後自動歸零。留空表示永久有效</p>
          </div>
        </div>
        <DialogFooter className="shrink-0 border-t pt-3 mt-0">
          <Button variant="ghost" onClick={onClose}>取消</Button>
          <Button onClick={handleSave} disabled={updateBook.isPending || uploadingCover}>
            {(updateBook.isPending || uploadingCover) ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
            儲存設定
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {/* 套用到其他書本 Dialog */}
    <Dialog open={applyBooksDialogOpen} onOpenChange={v => !v && setApplyBooksDialogOpen(false)}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>套用到其他書本</DialogTitle>
          <DialogDescription>選擇要將目前自訂按鈕複製到哪些書本（會覆蓋目標書本的自訂按鈕）</DialogDescription>
        </DialogHeader>
        <div className="space-y-2 max-h-64 overflow-y-auto py-2">
          {allBooksQuery.isLoading && <p className="text-sm text-gray-400">載入中...</p>}
          {(allBooksQuery.data ?? []).filter((b: any) => b.id !== book?.id).map((b: any) => (
            <label key={b.id} className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 rounded px-2 py-1">
              <Checkbox
                checked={selectedApplyBookIds.includes(b.id)}
                onCheckedChange={v => setSelectedApplyBookIds(prev =>
                  v ? [...prev, b.id] : prev.filter(id => id !== b.id)
                )}
              />
              <span className="text-sm truncate">{b.title}</span>
            </label>
          ))}
          {!allBooksQuery.isLoading && (allBooksQuery.data ?? []).filter((b: any) => b.id !== book?.id).length === 0 && (
            <p className="text-sm text-gray-400">沒有其他書本</p>
          )}
        </div>
        <div className="flex items-center gap-2 border-t pt-2">
          <Button size="sm" variant="ghost" className="text-xs" onClick={() => {
            const others = (allBooksQuery.data ?? []).filter((b: any) => b.id !== book?.id).map((b: any) => b.id);
            setSelectedApplyBookIds(others);
          }}>全選</Button>
          <Button size="sm" variant="ghost" className="text-xs" onClick={() => setSelectedApplyBookIds([])}>取消全選</Button>
          <span className="text-xs text-gray-400 ml-auto">已選 {selectedApplyBookIds.length} 本</span>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setApplyBooksDialogOpen(false)}>取消</Button>
          <Button
            onClick={() => applyToBooksMutation.mutate({ bookId: book!.id, targetBookIds: selectedApplyBookIds })}
            disabled={selectedApplyBookIds.length === 0 || applyToBooksMutation.isPending}
          >
            {applyToBooksMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
            套用到 {selectedApplyBookIds.length} 本書
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {/* 自訂快捷按鈕新增/編輯 Dialog */}
    <Dialog open={customBtnDialogOpen} onOpenChange={v => !v && setCustomBtnDialogOpen(false)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{editingCustomBtn ? '編輯自訂按鈕' : '新增自訂按鈕'}</DialogTitle>
          <DialogDescription>設定學生將看到的快捷按鈕內容</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          {/* 按鈕文字 */}
          <div>
            <Label className="text-sm font-medium">按鈕文字</Label>
            <Input value={cbLabel} onChange={e => setCbLabel(e.target.value)} placeholder="如：我對答案有病問" className="mt-1" />
          </div>
          {/* 輸入類型 */}
          <div>
            <Label className="text-sm font-medium">互動類型</Label>
            <Select value={cbInputType} onValueChange={v => setCbInputType(v as any)}>
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="abcd">🗒 ABCD 選項 + 題號（學生選正確答案並輸入題號）</SelectItem>
                <SelectItem value="text">✏️ 文字輸入（學生自行填寫內容）</SelectItem>
                <SelectItem value="none">⚡ 直接發送（按下即直接送給 AI）</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {/* ABCD 說明文字 */}
          {cbInputType === 'abcd' && (
            <div>
              <Label className="text-sm font-medium">對話框說明文字</Label>
              <Input value={cbAbcdLabel} onChange={e => setCbAbcdLabel(e.target.value)} placeholder="請選擇正確答案並輸入題號" className="mt-1" />
            </div>
          )}
          {/* 文字輸入說明 */}
          {cbInputType === 'text' && (
            <div>
              <Label className="text-sm font-medium">輸入框說明文字</Label>
              <Input value={cbTextLabel} onChange={e => setCbTextLabel(e.target.value)} placeholder="請輸入您的問題" className="mt-1" />
            </div>
          )}
          {/* Prompt 模板 */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <Label className="text-sm font-medium">Prompt 模板</Label>
              <button
                type="button"
                className="text-xs text-indigo-600 hover:text-indigo-800 flex items-center gap-1 disabled:opacity-50"
                onClick={handleGeneratePrompt}
                disabled={!cbLabel || cbGenerating}
              >
                {cbGenerating ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                AI 自動生成
              </button>
            </div>
            <Textarea
              value={cbPromptTemplate}
              onChange={e => setCbPromptTemplate(e.target.value)}
              placeholder={cbInputType === 'abcd' ? '如：請問第 {questionNum} 題答案為何是 {answer}？以及為何其他選項是錯的？' : cbInputType === 'text' ? '如：{userInput}' : '如：請整理這頁的重點內容'}
              className="text-sm min-h-[80px]"
            />
            {cbInputType === 'abcd' && (
              <p className="text-xs text-gray-400 mt-1">可用佔位符：<code>&#123;questionNum&#125;</code>（題號）、<code>&#123;answer&#125;</code>（正確答案）</p>
            )}
            {cbInputType === 'text' && (
              <p className="text-xs text-gray-400 mt-1">可用佔位符：<code>&#123;userInput&#125;</code>（學生輸入的文字）</p>
            )}
          </div>
          {/* 快取开關（只在直接發送類型顯示） */}
          {cbInputType === 'none' && (
            <div className="flex items-center justify-between rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-2">
              <div>
                <p className="text-sm font-medium text-indigo-800">💾 快取結果到資料庫</p>
                <p className="text-xs text-indigo-500 mt-0.5">開啟後，同一頁再次按下此按鈕時直接讀快取，不重複消耗 token。删除按鈕後快取仍保留。</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={cbEnableCache}
                onClick={() => setCbEnableCache(v => !v)}
                className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  cbEnableCache ? 'bg-indigo-600' : 'bg-gray-200'
                }`}
              >
                <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition-transform ${
                  cbEnableCache ? 'translate-x-4' : 'translate-x-0'
                }`} />
              </button>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setCustomBtnDialogOpen(false)}>取消</Button>
          <Button
            onClick={handleSaveCustomBtn}
            disabled={createCustomBtn.isPending || updateCustomBtn.isPending}
          >
            {(createCustomBtn.isPending || updateCustomBtn.isPending) ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
            {editingCustomBtn ? '更新' : '新增'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}

// ===== 上傳新書本：多圖貼上辨識目錄大綱元件 =====
export function TocImagePasteSection({
  tocImages, setTocImages, analyzingToc, setAnalyzingToc,
  tocAnalyzed, setTocAnalyzed, structureLevel, onOutlineReady
}: {
  tocImages: Array<{ dataUrl: string; mimeType: string }>;
  setTocImages: React.Dispatch<React.SetStateAction<Array<{ dataUrl: string; mimeType: string }>>>;
  analyzingToc: boolean;
  setAnalyzingToc: React.Dispatch<React.SetStateAction<boolean>>;
  tocAnalyzed: boolean;
  setTocAnalyzed: React.Dispatch<React.SetStateAction<boolean>>;
  structureLevel: 2 | 3 | 4 | 5;
  onOutlineReady: (chapters: any[]) => void;
}) {
  const analyzeFullOutline = trpc.smartBookAdmin.analyzeFullOutlineFromImages.useMutation();
  const [expanded, setExpanded] = React.useState(false);
  const [analyzeProgress, setAnalyzeProgress] = React.useState<{ current: number; total: number } | null>(null);

  // 監聽 Ctrl+V 貼圖（只在展開時有效）
  React.useEffect(() => {
    if (!expanded) return;
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          const mimeType = item.type;
          compressImage(blob, 1920, 0.8).then((dataUrl) => {
            setTocImages(prev => [...prev, { dataUrl, mimeType }]);
            setTocAnalyzed(false);
          }).catch(() => {
            const reader = new FileReader();
            reader.onload = (ev) => {
              const dataUrl = ev.target?.result as string;
              setTocImages(prev => [...prev, { dataUrl, mimeType }]);
              setTocAnalyzed(false);
            };
            reader.readAsDataURL(blob);
          });
          break;
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [expanded, setTocImages, setTocAnalyzed]);

  const handleAnalyze = async () => {
    if (tocImages.length === 0) return;
    setAnalyzingToc(true);
    setAnalyzeProgress({ current: 1, total: 1 });
    try {
      // 全部圖片一起送給 AI 辨識（AI 可看到完整目錄結構，辨識效果更好）
      const allChapters: any[] = [];
      const result = await analyzeFullOutline.mutateAsync({
        images: tocImages.map(img => ({ base64: img.dataUrl.split(',')[1] || '', mimeType: img.mimeType })),
        structureLevel,
      });
      if (result.chapters && result.chapters.length > 0) {
        allChapters.push(...result.chapters);
      }
      if (allChapters.length > 0) {
        // 將 AI 辨識結果轉換為 previewChapters 格式，重新編號
        const chapters = allChapters.map((ch: any, i: number) => ({
          chapterNumber: i + 1,
          title: ch.chapterTitle || `第${i + 1}章`,
          startPage: 0, // 待 PDF 書籤換算
          endPage: 0,   // 待 PDF 書籤換算
          sortOrder: i,
          bookPageLabel: ch.bookPageLabel || '',
          sections: (ch.sections || []).map((sec: any, si: number) => ({
            sectionNumber: si + 1,
            title: sec.title || `第${si + 1}節`,
            startPage: 0, // 待換算
            sortOrder: si,
            bookPageLabel: sec.bookPageLabel || '',
          })),
        }));
        setTocAnalyzed(true);
        onOutlineReady(chapters);
        toast.success(`✓ 辨識完成！共 ${chapters.length} 章，${chapters.reduce((acc: number, ch: any) => acc + (ch.sections?.length || 0), 0)} 節`);
      } else {
        toast.error('未辨識到章節資料，請確認截圖內容包含目錄資訊');
      }
    } catch (e: any) {
      toast.error('辨識失敗：' + (e?.message || '未知錯誤'));
    } finally {
      setAnalyzingToc(false);
      setAnalyzeProgress(null);
    }
  };

  return (
    <div className="border rounded-lg overflow-hidden">
      <button
        type="button"
        className="w-full flex items-center justify-between px-3 py-2 bg-purple-50 hover:bg-purple-100 transition-colors text-left"
        onClick={() => setExpanded(v => !v)}
      >
        <div className="flex items-center gap-2">
          <span className="text-purple-700 font-medium text-sm">📷 貼上目錄截圖（可選）</span>
          {tocImages.length > 0 && (
            <span className="text-xs bg-purple-200 text-purple-800 px-1.5 py-0.5 rounded-full">{tocImages.length} 張</span>
          )}
          {tocAnalyzed && (
            <span className="text-xs bg-green-200 text-green-800 px-1.5 py-0.5 rounded-full">✓ 已辨識</span>
          )}
        </div>
        <span className="text-purple-500 text-xs">{expanded ? '▲ 收起' : '▼ 展開'}</span>
      </button>
      {expanded && (
        <div className="p-3 space-y-2 bg-white">
          <p className="text-xs text-gray-500">截圖目錄頁後按 <kbd className="bg-gray-100 px-1 rounded">Ctrl+V</kbd> 貼上，可貼多張。AI 辨識章節名稱和節，上傳 PDF 後自動換算實際頁碼。</p>
          {/* 截圖縮圖列表 */}
          {tocImages.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {tocImages.map((img, i) => (
                <div key={i} className="relative group">
                  <img src={img.dataUrl} alt={`目錄截圖 ${i + 1}`}
                    className="h-20 w-auto rounded border object-contain bg-gray-50" />
                  <button
                    onClick={() => { setTocImages(prev => prev.filter((_, j) => j !== i)); setTocAnalyzed(false); }}
                    className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full w-4 h-4 text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  >✕</button>
                  <span className="absolute bottom-0 left-0 right-0 text-center text-xs bg-black/50 text-white rounded-b">{i + 1}</span>
                </div>
              ))}
              <div
                className="h-20 w-16 border-2 border-dashed border-purple-300 rounded flex items-center justify-center text-purple-400 text-xs cursor-pointer hover:border-purple-500 hover:text-purple-600 transition-colors"
                title="繼續貼圖（Ctrl+V）"
              >
                +貼圖
              </div>
            </div>
          )}
          {tocImages.length === 0 && (
            <div className="border-2 border-dashed border-purple-200 rounded-lg py-6 text-center text-xs text-purple-400">
              截圖目錄頁後按 Ctrl+V 貼上
            </div>
          )}
          {tocImages.length > 0 && (
            <div className="flex gap-2">
              <Button
                size="sm" className="flex-1 bg-purple-600 hover:bg-purple-700 text-white"
                onClick={handleAnalyze} disabled={analyzingToc}
              >
                {analyzingToc
                  ? <><Loader2 className="w-3 h-3 mr-1 animate-spin" />{analyzeProgress ? `辨識第 ${analyzeProgress.current}/${analyzeProgress.total} 張...` : 'AI 辨識中...'}</>
                  : `✨ AI 辨識大綱（${tocImages.length} 張圖）`
                }
              </Button>
              <Button variant="ghost" size="sm" className="text-xs"
                onClick={() => { setTocImages([]); setTocAnalyzed(false); }}>
                清除
              </Button>
            </div>
          )}
          {tocAnalyzed && (
            <p className="text-xs text-green-600">✓ 大綱已辨識，上傳 PDF 後系統將自動配合書籤換算實際頁碼</p>
          )}
        </div>
      )}
    </div>
  );
}

// ===== 貼圖辨識章元件 =====
export function ChapterImagePasteZone({
  onClose, onChapters
}: {
  onClose: () => void;
  onChapters: (chapters: any[]) => void;
}) {
  const [pastedImage, setPastedImage] = React.useState<string | null>(null);
  const [mimeType, setMimeType] = React.useState('image/png');
  const [analyzing, setAnalyzing] = React.useState(false);
  const analyzeImage = trpc.smartBookAdmin.analyzeOutlineImage.useMutation();

  React.useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          setMimeType(item.type);
          compressImage(blob, 1920, 0.8).then((dataUrl) => {
            setPastedImage(dataUrl);
            setMimeType('image/jpeg');
          }).catch(() => {
            const reader = new FileReader();
            reader.onload = (ev) => setPastedImage(ev.target?.result as string);
            reader.readAsDataURL(blob);
          });
          break;
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, []);

  const handleAnalyze = async () => {
    if (!pastedImage) return;
    setAnalyzing(true);
    try {
      const base64 = pastedImage.split(',')[1] || '';
      // 用特別 prompt 辨識章
      const result = await analyzeImage.mutateAsync({
        imageBase64: base64,
        mimeType,
        chapterTitle: '__CHAPTERS__', // 特殊標記，讓後端知道要辨識章
      });
      if (result.sections && result.sections.length > 0) {
        // 將節資料轉換為章資料
        const chapters = result.sections.map((s: any, i: number) => ({
          chapterNumber: i + 1,
          title: s.title || `第${i + 1}章`,
          startPage: typeof s.startPage === 'number' ? s.startPage : 1,
          endPage: typeof s.startPage === 'number' ? s.startPage : 1,
          sortOrder: i,
          sections: [],
        }));
        onChapters(chapters);
      } else {
        toast.error('未辨識到章資料，請確認截圖內容包含目錄章資訊');
      }
    } catch (e: any) {
      toast.error('辨識失敗：' + (e?.message || '未知錯誤'));
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="mt-2 border border-purple-200 bg-purple-50 rounded-lg px-3 py-2">
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs text-purple-700 font-medium">📷 貼上目錄截圖（Ctrl+V）自動辨識章</span>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xs">✕</button>
      </div>
      {!pastedImage ? (
        <div className="border-2 border-dashed border-purple-300 rounded text-center py-3 text-xs text-purple-400">
          請截圖目錄頁（章的部分），然後按 Ctrl+V 貼上
        </div>
      ) : (
        <div className="space-y-1">
          <img src={pastedImage} alt="目錄截圖" className="max-h-32 rounded border object-contain w-full" />
          <div className="flex gap-1">
            <Button size="sm" className="flex-1 h-6 text-xs bg-purple-600 hover:bg-purple-700 text-white"
              onClick={handleAnalyze} disabled={analyzing}>
              {analyzing ? <><Loader2 className="w-3 h-3 mr-1 animate-spin" />辨識中...</> : '✨ AI 辨識章'}
            </Button>
            <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={() => setPastedImage(null)}>重貼</Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ===== 貼圖辨識節元件 =====
export function OutlineImagePasteZone({
  chapterTitle, chapterIdx, onClose, onSections
}: {
  chapterTitle: string;
  chapterIdx: number;
  onClose: () => void;
  onSections: (secs: any[]) => void;
}) {
  const [pastedImage, setPastedImage] = React.useState<string | null>(null);
  const [mimeType, setMimeType] = React.useState('image/png');
  const [analyzing, setAnalyzing] = React.useState(false);
  const zoneRef = React.useRef<HTMLDivElement>(null);
  const analyzeImage = trpc.smartBookAdmin.analyzeOutlineImage.useMutation();

  // 監聽貼上事件
  React.useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          setMimeType(item.type);
          compressImage(blob, 1920, 0.8).then((dataUrl) => {
            setPastedImage(dataUrl);
            setMimeType('image/jpeg');
          }).catch(() => {
            const reader = new FileReader();
            reader.onload = (ev) => setPastedImage(ev.target?.result as string);
            reader.readAsDataURL(blob);
          });
          break;
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, []);

  const handleAnalyze = async () => {
    if (!pastedImage) return;
    setAnalyzing(true);
    try {
      // 取得 base64 部分（去掉 data:image/...;base64, 前置）
      const base64 = pastedImage.split(',')[1] || '';
      const result = await analyzeImage.mutateAsync({
        imageBase64: base64,
        mimeType,
        chapterTitle,
      });
      if (result.sections && result.sections.length > 0) {
        onSections(result.sections);
        toast.success(`辨識到 ${result.sections.length} 個節`);
      } else {
        toast.error('未辨識到節資料，請確認截圖內容包含目錄節資訊');
      }
    } catch (e: any) {
      toast.error('辨識失敗：' + (e?.message || '未知錯誤'));
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div ref={zoneRef} className="border-t border-purple-200 bg-purple-50 px-3 py-2">
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs text-purple-700 font-medium">📷 貼上目錄截圖（Ctrl+V）自動辨識節</span>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xs">✕</button>
      </div>
      {!pastedImage ? (
        <div className="border-2 border-dashed border-purple-300 rounded text-center py-3 text-xs text-purple-400">
          請截圖目錄頁，然後按 Ctrl+V 貼上
        </div>
      ) : (
        <div className="space-y-1">
          <img src={pastedImage} alt="目錄截圖" className="max-h-32 rounded border object-contain w-full" />
          <div className="flex gap-1">
            <Button size="sm" className="flex-1 h-6 text-xs bg-purple-600 hover:bg-purple-700 text-white"
              onClick={handleAnalyze} disabled={analyzing}>
              {analyzing ? <><Loader2 className="w-3 h-3 mr-1 animate-spin" />辨識中...</> : '✨ AI 辨識節'}
            </Button>
            <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={() => setPastedImage(null)}>重貼</Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ===== 上傳書本對話框（含大綱預覽步驟）=====
type OutlineSection = {
  sectionNumber: number;
  title: string;
  startPage?: number;
  endPage?: number;
  sortOrder: number;
  bookPageLabel?: string;
  tocCode?: string;
};

type OutlineChapter = {
  chapterNumber: number;
  title: string;
  startPage: number;
  endPage: number;
  sortOrder: number;
  sections?: OutlineSection[];
  partTitle?: string; // 所屬篇名（三層結構用）或所屬部名（structureLevel=5 用）
  chapterTitle?: string; // 中間層章名（篇→章→節 結構中，手動填入的章標題）
  bookPageLabel?: string;
  tocCode?: string;
};

async function fileToBase64(file: File): Promise<{ base64: string; fileName: string }> {
  const isWordFile = file.name.toLowerCase().endsWith('.doc') || file.name.toLowerCase().endsWith('.docx');
  if (isWordFile) {
    const formData = new FormData();
    formData.append('file', file);
    const convRes = await fetch('/api/convert/word-to-pdf', { method: 'POST', body: formData, credentials: 'include' });
    if (!convRes.ok) {
      const err = await convRes.json().catch(() => ({ error: '轉換失敗' }));
      throw new Error(err.error || 'Word 轉 PDF 失敗');
    }
    const convData = await convRes.json();
    const pdfRes = await fetch(convData.pdfUrl);
    const pdfBlob = await pdfRes.blob();
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        // dataURL format: "data:application/pdf;base64,XXXX"
        resolve(result.split(',')[1] || '');
      };
      reader.onerror = () => reject(new Error('FileReader 失敗'));
      reader.readAsDataURL(pdfBlob);
    });
    return { base64, fileName: convData.pdfFileName };
  }
  // 使用 FileReader 處理大型 PDF（避免 btoa + reduce 的堆疊溢位問題）
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      // dataURL format: "data:application/pdf;base64,XXXX"
      resolve(result.split(',')[1] || '');
    };
    reader.onerror = () => reject(new Error('FileReader 失敗'));
    reader.readAsDataURL(file);
  });
  return { base64, fileName: file.name };
}

export function UploadBookDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const utils = trpc.useUtils();
  const [step, setStep] = useState<'form' | 'preview'>('form');
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [description, setDescription] = useState("");
  const [uploadContentType, setUploadContentType] = useState<"book" | "handout">("book");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [converting, setConverting] = useState(false);
  const [confirmPdfOnlyUpload, setConfirmPdfOnlyUpload] = useState(false);
  const [cachedPdfBase64, setCachedPdfBase64] = useState('');
  const [cachedFileName, setCachedFileName] = useState('');
  // 新流程：S3 URL 快取（取代 base64 傳輸，解決 Cloud Run 超時問題）
  const [cachedPdfUrl, setCachedPdfUrl] = useState('');
  const [cachedTempKey, setCachedTempKey] = useState(''); // S3 key（包含完整路徑，如 smart-books/temp/xxx.pdf）
  const [uploadProgress, setUploadProgress] = useState<string>('');
  const [previewChapters, setPreviewChapters] = useState<OutlineChapter[]>([]);
  const [previewTotalPages, setPreviewTotalPages] = useState(0);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editStart, setEditStart] = useState(0);
  const [editEnd, setEditEnd] = useState(0);
  // 節編輯狀態：[chapterIdx, sectionIdx]
  const [editingSec, setEditingSec] = useState<[number, number] | null>(null);
  const [editSecTitle, setEditSecTitle] = useState('');
  const [editSecStart, setEditSecStart] = useState(0);
  const [editSecEnd, setEditSecEnd] = useState(0);
  // 快速產生節：每個章節的輸入數字 Map
  const [quickSecCount, setQuickSecCount] = useState<Record<number, string>>({});
  // 貼圖辨識章的顯示狀態
  const [showChapterPaste, setShowChapterPaste] = useState(false);

  const [autoProcess, setAutoProcess] = useState(false); // 固定為分階段確認流程，不再使用全自動跳過確認
  // 非同步 Job 模式（繞過 Cloud Run 180s timeout）
  const [previewJobId, setPreviewJobId] = useState<string | null>(null);
  const [structureLevel, setStructureLevel] = useState<2|3|4|5>(2); // 書本結構層級：2=章→節, 3=篇→章→節, 4=部→篇→章→節, 5=部→主題→題型
  const [autoDifficulty, setAutoDifficulty] = useState<'easy'|'medium'|'hard'|'mixed'>('mixed');
  const [autoBookId, setAutoBookId] = useState<number | null>(null);
  // 確認大綱後自動處理選項
  const [confirmAndAutoProcess, setConfirmAndAutoProcess] = useState(false);
  const [confirmDifficulty, setConfirmDifficulty] = useState<'easy'|'medium'|'hard'|'mixed'>(() => (localStorage.getItem('batchDifficulty') as any) || 'mixed');
  const [confirmQuestionsPerChapter, setConfirmQuestionsPerChapter] = useState<number>(() => parseInt(localStorage.getItem('batchQuestionsPerChapter') || '5', 10));
  const [pendingAutoBookId, setPendingAutoBookId] = useState<number | null>(null);
  // 解題書模式：父層標記 state（Set of chapter indices that are parent/主題 level）
  const [parentMarkers, setParentMarkers] = useState<Set<number>>(new Set());

  // 自動偵測同格式的標題（如「主題X」、「篇X」、「第X章」等）
  const detectSameFormatPattern = (title: string): RegExp | null => {
    // 主題X 格式
    if (/^主題\s*\d+/.test(title)) return /^主題\s*\d+/;
    // 篇X 格式
    if (/^第[一二三四五六七八九十百\d]+篇/.test(title)) return /^第[一二三四五六七八九十百\d]+篇/;
    // 部X 格式
    if (/^第[一二三四五六七八九十百\d]+部/.test(title)) return /^第[一二三四五六七八九十百\d]+部/;
    // 第X部分 格式
    if (/^第[一二三四五六七八九十百\d]+部分/.test(title)) return /^第[一二三四五六七八九十百\d]+部分/;
    // 第X章 格式
    if (/^第[一二三四五六七八九十百\d]+章/.test(title)) return /^第[一二三四五六七八九十百\d]+章/;
    // 數字.X 格式（如「1. 刑法ABC」）
    if (/^\d+\.\s/.test(title)) return /^\d+\.\s/;
    return null;
  };

  const toggleParentMarker = (idx: number) => {
    const title = previewChapters[idx]?.title || '';
    const pattern = detectSameFormatPattern(title);
    setParentMarkers(prev => {
      const next = new Set(prev);
      if (next.has(idx)) {
        // 取消勾選：只取消這一個
        next.delete(idx);
      } else {
        // 勾選：自動偵測同格式的所有項目一起勾選
        next.add(idx);
        if (pattern) {
          previewChapters.forEach((ch, i) => {
            if (pattern.test(ch.title || '')) next.add(i);
          });
        }
      }
      return next;
    });
  };

  // AI 視覺辨識相關 state
  const [useVisualDetect, setUseVisualDetect] = useState(false);
  const [visualScanStart, setVisualScanStart] = useState(1);
  const [visualScanEnd, setVisualScanEnd] = useState(20);
  // 目錄截圖（多張）：用戶 Ctrl+V 貼上，AI 辨識完整大綱
  const [tocImages, setTocImages] = React.useState<Array<{ dataUrl: string; mimeType: string }>>([]);
  const [analyzingToc, setAnalyzingToc] = React.useState(false);
  const [tocAnalyzed, setTocAnalyzed] = React.useState(false);

  const uploadAndAutoProcess = trpc.smartBookAdmin.uploadAndAutoProcess.useMutation({
    onSuccess: (data) => {
      setAutoBookId(data.bookId);
      utils.smartBookAdmin.list.invalidate();
      toast.success('已開始全自動處理！請稍候，可在書本列表查看進度');
      handleClose();
    },
    onError: (err) => toast.error('全自動處理失敗：' + err.message),
  });

  // AI 視覺辨識：直接呼叫 analyzeFullOutlineFromImages
  const analyzeFullOutlineForVisual = trpc.smartBookAdmin.analyzeFullOutlineFromImages.useMutation();

  // 非同步 Job：啟動大綱分析
  const startPreviewJobMutation = trpc.smartBookAdmin.startPreviewJob.useMutation({
    onError: (err) => {
      toast.error('啟動分析失敗：' + err.message);
      setConverting(false);
      setUploadProgress('');
    },
  });
  // 非同步 Job：輪詢狀態（每 3 秒，直到完成或失敗）
  const previewJobStatus = trpc.smartBookAdmin.getPreviewJobStatus.useQuery(
    { jobId: previewJobId ?? '' },
    {
      enabled: !!previewJobId,
      refetchInterval: (query) => {
        const d = query.state.data;
        if (!d) return 3000;
        if (d.status === 'done' || d.status === 'error') return false;
        return 3000;
      },
    }
  );
  // 監聽 job 狀態變化
  React.useEffect(() => {
    if (!previewJobStatus.data) return;
    const d = previewJobStatus.data;
    if (d.status === 'running') {
      setUploadProgress((d as any).progress || 'AI 分析中...');
    } else if (d.status === 'done') {
      const result = (d as any).result;
      setPreviewJobId(null);
      setConverting(false);
      setUploadProgress('');
      if (result) {
        setPreviewTotalPages(result.totalPages);
        if (result.chapters && result.chapters.length > 0) {
          // 如果已有貼圖辨識的大綱（tocAnalyzed=true），用書籤頁碼更新貼圖辨識的章名，保留貼圖辨識的完整章名
          setPreviewChapters(prev => {
            const bookmarkChapters = result.chapters as any[];
            if (tocAnalyzed && prev.length > 0) {
              // 已有貼圖辨識結果：將書籤頁碼對戠到貼圖辨識的章（依章號順序對戠）
              return prev.map((ch, i) => {
                const bm = bookmarkChapters[i];
                if (bm) {
                  // 如果書籤結果有節頁碼，用書籤節頁碼更新貼圖辨識的節名稱
                  let mergedSections = ch.sections;
                  if (bm.sections && bm.sections.length > 0 && ch.sections && ch.sections.length > 0) {
                    // 依節號順序對戠：保留貼圖辨識的節名，用書籤的頁碼
                    mergedSections = ch.sections.map((sec, si) => {
                      const bmSec = bm.sections[si];
                      if (bmSec) {
                        return {
                          ...sec,
                          startPage: bmSec.startPage ?? sec.startPage,
                          endPage: bmSec.endPage ?? sec.endPage,
                          // 保留貼圖辨識的節名，不覆蓋
                        };
                      }
                      return sec;
                    });
                  } else if (bm.sections && bm.sections.length > 0 && (!ch.sections || ch.sections.length === 0)) {
                    // 貼圖辨識沒有節，用書籤的節
                    mergedSections = bm.sections;
                  }
                  return {
                    ...ch,
                    startPage: bm.startPage ?? ch.startPage,
                    endPage: bm.endPage ?? ch.endPage,
                    sections: mergedSections,
                    // 保留貼圖辨識的完整章名，不覆蓋
                  };
                }
                return ch;
              });
            }
            // 沒有貼圖辨識，直接用書籤結果（正規化 chapterTitle → title）
            return bookmarkChapters.map((ch: any, i: number) => ({
              ...ch,
              title: ch.title || ch.chapterTitle || `第${i + 1}章`,
              sortOrder: i,
              sections: (ch.sections || []).map((sec: any, si: number) => ({
                ...sec,
                sectionNumber: sec.sectionNumber ?? si + 1,
                title: sec.title || `第${si + 1}節`,
                startPage: sec.startPage ?? 0,
                endPage: sec.endPage ?? 0,
                sortOrder: sec.sortOrder ?? si,
              })),
            }));
          });
          if (result.tocFound === false && result.chapters.length === 0) {
            toast.error('AI 視覺辨識未找到目錄，請調整揃描頁碼範圍後重試');
            return;
          }
          if (result.tocFound !== undefined) {
            toast.success(`AI 視覺辨識完成！共辨識到 ${result.chapters.length} 個章節`);
          }
          setStep('preview');
        } else {
          toast.error('未偵測到章節結構，請嘗試調整層級設定');
        }
      }
    } else if (d.status === 'error') {
      setPreviewJobId(null);
      setConverting(false);
      setUploadProgress('');
      toast.error('大綱偵測失敗：' + ((d as any).error || '未知錯誤'));
    }
  }, [previewJobStatus.data, tocAnalyzed]);

  const previewOutline = trpc.smartBookAdmin.previewOutline.useMutation({
    onSuccess: (data) => {
      setPreviewTotalPages(data.totalPages);
      setPreviewChapters(data.chapters.map((ch, i) => ({ ...ch, sortOrder: i })));
      setStep('preview');
    },
    onError: (err) => toast.error('大綱偵測失敗：' + err.message),
  });
  const visualDetectOutline = trpc.smartBookAdmin.visualDetectOutline.useMutation({
    onSuccess: (data) => {
      setPreviewTotalPages(data.totalPages);
      if (!data.tocFound || data.chapters.length === 0) {
        toast.error('AI 視覺辨識未找到目錄，請調整掃描頁碼範圍後重試');
        return;
      }
      setPreviewChapters(data.chapters.map((ch, i) => ({ ...ch, sortOrder: i })));
      toast.success(`AI 視覺辨識完成！共辨識到 ${data.chapters.length} 個章節`);
      setStep('preview');
    },
    onError: (err) => toast.error('AI 視覺辨識失敗：' + err.message),
  });
  const batchProcessAfterConfirm = trpc.smartBookAdmin.batchProcessBook.useMutation({
    onSuccess: () => toast.info('已開始全自動處理！請進入書本詳情頁查看進度'),
    onError: (err) => toast.error('自動處理啟動失敗：' + err.message),
  });
  const uploadTempPdf = trpc.smartBookAdmin.uploadTempPdf.useMutation();

  const uploadWithOutline = trpc.smartBookAdmin.uploadWithOutline.useMutation({
    onSuccess: (data) => {
      utils.smartBookAdmin.list.invalidate();
      if (confirmAndAutoProcess && data.bookId) {
        // 建立書本後，記錄 bookId，等待文字提取完成再觸發全自動處理
        setPendingAutoBookId(data.bookId);
        toast.success('書本建立成功！章節已建立，可在後台點「重新處理」提取全文後開始全自動處理...');
      } else {
        toast.success('書本建立成功！可在後台點「重新處理」提取全文。');
      }
      handleClose();
    },
    onError: (err) => toast.error('建立失敗：' + err.message),
  });

  // 中間層相關 state
  const createPdfBookWithoutAi = trpc.smartBookAdmin.createPdfBookWithoutAi.useMutation({
    onSuccess: () => {
      utils.smartBookAdmin.list.invalidate();
      toast.success('PDF 已上傳！正在自動拆頁中，完成後即可使用。');
      handleClose();
    },
    onError: (err) => toast.error('建立書本失敗：' + err.message),
    onSettled: () => {
      setConverting(false);
      setUploadProgress('');
    },
  });

  const [showAddChapterLayer, setShowAddChapterLayer] = useState(false);
  const [chapterLayerName, setChapterLayerName] = useState('章');
  const [hasChapterLayer, setHasChapterLayer] = useState(false);

  const handleClose = () => {
    setStep('form');
    setTitle(''); setAuthor(''); setDescription(''); setUploadContentType('book');
    setPdfFile(null); setCoverFile(null);
    setCachedPdfBase64(''); setCachedFileName('');
    setCachedPdfUrl(''); setCachedTempKey(''); setUploadProgress('');
    setPreviewChapters([]); setPreviewTotalPages(0);
    setEditingIdx(null);
    setConfirmPdfOnlyUpload(false);
    setTocImages([]); setAnalyzingToc(false); setTocAnalyzed(false);
    setParentMarkers(new Set());
    setHasChapterLayer(false);
    setChapterLayerName('章');
    onClose();
  };

  const handleCreatePdfOnlyBook = async () => {
    if (!pdfFile || !title.trim()) {
      toast.error('請先選 PDF 並輸入書名');
      return;
    }
    if (!pdfFile.name.toLowerCase().endsWith('.pdf')) {
      toast.error('略過 AI 偵測模式請選 PDF 檔');
      return;
    }

    setConverting(true);
    setUploadProgress('正在上傳 PDF...');
    try {
      const formData = new FormData();
      formData.append('file', pdfFile, pdfFile.name);
      const uploadRes = await fetch('/api/upload-smart-book-pdf', {
        method: 'POST',
        body: formData,
        credentials: 'include',
      });
      if (!uploadRes.ok) {
        const errData = await uploadRes.json().catch(() => ({ error: '上傳失敗' }));
        throw new Error(errData.error || '上傳 PDF 失敗');
      }

      const tempResult = await uploadRes.json() as { pdfUrl: string; tempKey: string; fileName: string; totalPages?: number };
      let coverBase64: string | undefined;
      let coverFileName: string | undefined;
      if (coverFile) {
        const buf = await coverFile.arrayBuffer();
        coverBase64 = btoa(new Uint8Array(buf).reduce((d, b) => d + String.fromCharCode(b), ''));
        coverFileName = coverFile.name;
      }

      setUploadProgress('正在建立書本...');
      createPdfBookWithoutAi.mutate({
        title: title.trim(),
        author,
        description,
        contentType: uploadContentType,
        pdfUrl: tempResult.pdfUrl,
        tempKey: tempResult.tempKey,
        fileName: tempResult.fileName,
        totalPages: tempResult.totalPages,
        coverBase64,
        coverFileName,
      });
    } catch (err: any) {
      toast.error('建立書本失敗：' + (err?.message || '未知錯誤'));
      setConverting(false);
      setUploadProgress('');
    }
  };

  const handlePreview = async () => {
    if (!pdfFile || !title) return;
    setConverting(true);
    try {
      // 分階段確認流程：先用 multipart/form-data 上傳 PDF 到 S3
      // 繞過 Cloud Run 32MB JSON body 限制（base64 會膨脹33%，16MB PDF = 22MB JSON）
      setUploadProgress('正在上傳 PDF...');

      // 如果是 Word 檔，先轉換為 PDF
      let uploadFile: File = pdfFile;
      let fileName = pdfFile.name;
      const isWordFile = pdfFile.name.toLowerCase().endsWith('.doc') || pdfFile.name.toLowerCase().endsWith('.docx');
      if (isWordFile) {
        const wordFormData = new FormData();
        wordFormData.append('file', pdfFile);
        const convRes = await fetch('/api/convert/word-to-pdf', { method: 'POST', body: wordFormData, credentials: 'include' });
        if (!convRes.ok) {
          const err = await convRes.json().catch(() => ({ error: 'Word 轉換失敗' }));
          throw new Error(err.error || 'Word 轉 PDF 失敗');
        }
        const convData = await convRes.json();
        const pdfRes = await fetch(convData.pdfUrl);
        const pdfBlob = await pdfRes.blob();
        uploadFile = new File([pdfBlob], convData.pdfFileName, { type: 'application/pdf' });
        fileName = convData.pdfFileName;
      }

      // 用 multipart/form-data 上傳 PDF（不需要 base64 編碼）
      const formData = new FormData();
      formData.append('file', uploadFile, fileName);
      const uploadRes = await fetch('/api/upload-smart-book-pdf', {
        method: 'POST',
        body: formData,
        credentials: 'include',
      });
      if (!uploadRes.ok) {
        const errData = await uploadRes.json().catch(() => ({ error: '上傳失敗' }));
        throw new Error(errData.error || '上傳 PDF 失敗');
      }
      const tempResult = await uploadRes.json() as { pdfUrl: string; tempKey: string; fileName: string };
      setCachedPdfUrl(tempResult.pdfUrl);
      setCachedTempKey(tempResult.tempKey); // 保存完整 S3 key（包含 smart-books/temp/ 前綴）
      setCachedPdfBase64('');
      setCachedFileName(tempResult.fileName);

      if (useVisualDetect) {
        // === AI 視覺辨識模式：前端自動用 pdfjs-dist 渲染目錄頁為圖片 ===
        setUploadProgress(`正在渲染 PDF 目錄頁（第 ${visualScanStart}-${visualScanEnd} 頁）...`);
        try {
          const pdfjsLib = await import('pdfjs-dist');
          pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
          const arrayBuffer = await uploadFile.arrayBuffer();
          const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
          const totalPdfPages = pdf.numPages;
          const startP = Math.max(1, visualScanStart);
          const endP = Math.min(totalPdfPages, visualScanEnd);
          const renderedImages: Array<{ base64: string; mimeType: string }> = [];
          for (let pageNum = startP; pageNum <= endP; pageNum++) {
            setUploadProgress(`渲染目錄頁 ${pageNum}/${endP}...`);
            const page = await pdf.getPage(pageNum);
            const viewport = page.getViewport({ scale: 1.5 });
            const canvas = document.createElement('canvas');
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            const ctx = canvas.getContext('2d')!;
            await page.render({ canvasContext: ctx, viewport }).promise;
            const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
            renderedImages.push({ base64: dataUrl.split(',')[1] || '', mimeType: 'image/jpeg' });
          }
          setUploadProgress(`AI 視覺辨識中（共 ${renderedImages.length} 頁圖）...`);
          const result = await analyzeFullOutlineForVisual.mutateAsync({
            images: renderedImages,
            structureLevel,
          });
          setConverting(false);
          setUploadProgress('');
          if (result.chapters && result.chapters.length > 0) {
            setPreviewTotalPages(result.totalPages || totalPdfPages);
            // structureLevel=5：過濾掉「第N部分」標題行和前言類文字（版序、know how 等）
            const isExerciseBookMode = structureLevel === 5;
            const isBuTitle = (t: string) => /^第\d+部分/.test(t.trim());
            const isNonContent = (t: string) => /版序|版本序|know\s*how|使用本書|前言|序言|目錄|凡例|出版|編者|作者序/i.test(t.trim());
            // 解題書模式：對題型標題截掉括號內的考題來源（如「105政大轉學考第1題」）
            const trimExamSource = (t: string): string => {
              if (!isExerciseBookMode) return t;
              // 題型行：截掉第N.M 標題名稱後的第一個括號（包含括號內容）
              // 例：「題型1.1 刑法的體系架構（105政大轉學考第1題）」 → 「題型1.1 刑法的體系架構」
              return t
                .replace(/（.*$/, '')   // 截掉全形左括號後的所有內容
                .replace(/\(.*$/, '')    // 截掉半形左括號後的所有內容
                .replace(/·{3,}.*$/, '') // 截掉點點點後的頁碼
                .trim();
            };
            const filteredChapters = isExerciseBookMode
              ? result.chapters.filter((ch: any) => {
                  const t = (ch.chapterTitle || ch.title || '').trim();
                  return !isBuTitle(t) && !isNonContent(t);
                }).map((ch: any) => ({
                  ...ch,
                  chapterTitle: trimExamSource(ch.chapterTitle || ch.title || ''),
                }))
              : result.chapters;
            setPreviewChapters(filteredChapters.map((ch: any, i: number) => ({
              ...ch,
              // 正規化：AI 辨識回傳 chapterTitle，需轉換為 title
              title: ch.title || ch.chapterTitle || `第${i + 1}章`,
              sortOrder: i,
              sections: (ch.sections || []).map((sec: any, si: number) => ({
                ...sec,
                sectionNumber: sec.sectionNumber ?? si + 1,
                title: sec.title || `第${si + 1}節`,
                startPage: sec.startPage ?? 0,
                endPage: sec.endPage ?? 0,
                sortOrder: sec.sortOrder ?? si,
              })),
            })));
            setTocAnalyzed(true);
            toast.success(`AI 視覺辨識完成！共辨識到 ${filteredChapters.length} 個章節`);
            setStep('preview');
          } else {
            toast.error('AI 視覺辨識未找到目錄，請調整描揃頁碼範圍後重試');
          }
          return;
        } catch (vErr: any) {
          console.error('[visualDetect] 視覺辨識失敗:', vErr);
          toast.error('AI 視覺辨識失敗：' + vErr.message);
          setConverting(false);
          setUploadProgress('');
          return;
        }
      }

      setUploadProgress('PDF 上傳完成，正在啟動 AI 分析...');
      // 啟動非同步 Job（繞過 Cloud Run 180s timeout）
      const jobRes = await startPreviewJobMutation.mutateAsync({
        pdfUrl: tempResult.pdfUrl,
        fileName: tempResult.fileName,
        structureLevel,
        useVisual: false,
        scanStartPage: visualScanStart,
        scanEndPage: visualScanEnd,
      });
      setPreviewJobId(jobRes.jobId);
      setUploadProgress('AI 分析中，請稍候...');
    } catch (err: any) {
      toast.error('上傳失敗：' + err.message);
      setUploadProgress('');
      setConverting(false);
    }
    // converting 會在 job polling 完成後才設為 false
  };

  // 自動對應篇：根據章名中的「第一章」重複出現判斷篇的範圍
  const autoAssignParts = () => {
    if (!existingParts.length) {
      toast.error('請先建立篇（在上方篇管理區新增篇）');
      return;
    }
    // 偵測「第一章」模式（包含中文數字和阿拉伯數字）
    const firstChapterPattern = /^第[一1]章/;
    let currentPartIdx = 0;
    let partSwitchCount = -1;
    const updated = previewChapters.map((ch) => {
      const chTitle = ch.chapterTitle || ch.title || '';
      if (firstChapterPattern.test(chTitle)) {
        partSwitchCount++;
        currentPartIdx = partSwitchCount;
      }
      const assignedPart = existingParts[Math.min(currentPartIdx, existingParts.length - 1)];
      return { ...ch, partTitle: assignedPart };
    });
    setPreviewChapters(updated);
    toast.success('已自動對應篇！請檢查是否正確');
  };

  const handleConfirm = async () => {
    let coverBase64: string | undefined;
    let coverFileName: string | undefined;
    if (coverFile) {
      const buf = await coverFile.arrayBuffer();
      coverBase64 = btoa(new Uint8Array(buf).reduce((d, b) => d + String.fromCharCode(b), ''));
      coverFileName = coverFile.name;
    }
    if (!title.trim()) {
      toast.error('請先輸入書名');
      return;
    }

    // 解題書模式：如果有 parentMarkers，將平鋪項目重組為父層（主題）+ 子層（題型）
    let chaptersToProcess = previewChapters;
    if (structureLevel === 5 && parentMarkers.size > 0) {
      const restructured: OutlineChapter[] = [];
      let currentParent: OutlineChapter | null = null;
      previewChapters.forEach((ch, idx) => {
        if (parentMarkers.has(idx)) {
          // 這個是父層（主題）
          currentParent = { ...ch, sections: [] };
          restructured.push(currentParent);
        } else {
          // 這個是子層（題型）
          if (currentParent) {
            const sec: OutlineSection = {
              sectionNumber: (currentParent.sections?.length ?? 0) + 1,
              title: ch.title,
              startPage: ch.startPage ?? 0,
              endPage: ch.endPage ?? 0,
              sortOrder: currentParent.sections?.length ?? 0,
            };
            currentParent.sections = [...(currentParent.sections || []), sec];
          } else {
            // 沒有父層就直接加入
            restructured.push(ch);
          }
        }
      });
      chaptersToProcess = restructured.map((ch, ci) => ({ ...ch, chapterNumber: ci + 1, sortOrder: ci }));
    }

    // 自動証全章節的所有必要欄位
    const normalizedChapters = chaptersToProcess.map((ch, ci) => ({
      chapterNumber: ch.chapterNumber ?? ci + 1,
      title: ch.title || `第${ci + 1}章`,
      startPage: ch.startPage ?? 0,
      endPage: ch.endPage ?? 0,
      sortOrder: ch.sortOrder ?? ci,
      ...(ch.partTitle != null ? { partTitle: ch.partTitle } : {}),
      ...(ch.chapterTitle != null ? { chapterTitle: ch.chapterTitle } : {}),
      // bookPageLabel（如 10-1）即是章的 tocCode，若 tocCode 未設定則用 bookPageLabel
      ...(ch.tocCode != null ? { tocCode: ch.tocCode } : (ch.bookPageLabel ? { tocCode: ch.bookPageLabel } : {})),
      sections: (ch.sections || []).map((sec, si) => ({
        sectionNumber: sec.sectionNumber ?? si + 1,
        title: sec.title || `第${si + 1}節`,
        startPage: sec.startPage ?? 0,
        endPage: sec.endPage ?? 0,
        sortOrder: sec.sortOrder ?? si,
        ...(sec.bookPageLabel != null ? { bookPageLabel: sec.bookPageLabel } : {}),
        // bookPageLabel（如 10-2）即是 tocCode，若 tocCode 未設定則用 bookPageLabel
        ...(sec.tocCode != null ? { tocCode: sec.tocCode } : (sec.bookPageLabel ? { tocCode: sec.bookPageLabel } : {})),
      })),
    }));

    uploadWithOutline.mutate({
      title: title.trim(), author, description,
      contentType: uploadContentType,
      // 優先使用 S3 URL（新流程），fallback 到 base64（舊流程向後相容）
      ...(cachedPdfUrl ? { pdfUrl: cachedPdfUrl } : { pdfBase64: cachedPdfBase64 }),
      fileName: cachedFileName,
      // 使用完整的 S3 key（包含 smart-books/temp/ 前綴），避免只取檔名導致 storageGet 找不到檔案
      ...(cachedPdfUrl ? { tempKey: cachedTempKey || cachedPdfUrl.split('/').pop()?.split('?')[0] } : {}),
      totalPages: previewTotalPages || undefined, // 前端已知的總頁數
      coverBase64, coverFileName,
      structureLevel: structureLevel as 2 | 3 | 4 | 5,
      chapters: normalizedChapters,
    });
  };

  const saveEdit = () => {
    if (editingIdx === null) return;
    setPreviewChapters(prev => prev.map((ch, i) => i === editingIdx ? { ...ch, title: editTitle, startPage: editStart, endPage: editEnd } : ch));
    setEditingIdx(null);
  };

  const saveSecEdit = () => {
    if (!editingSec) return;
    const [ci, si] = editingSec;
    setPreviewChapters(prev => prev.map((ch, i) => {
      if (i !== ci) return ch;
      const newSections = (ch.sections || []).map((sec, j) =>
        j === si ? { ...sec, title: editSecTitle, startPage: editSecStart, endPage: editSecEnd } : sec
      );
      return { ...ch, sections: newSections };
    }));
    setEditingSec(null);
  };

  const addChapter = () => {
    const lastEnd = previewChapters.length > 0 ? previewChapters[previewChapters.length - 1].endPage : 0;
    const hasParts = previewChapters.some(ch => ch.partTitle);
    const lastPartTitle = hasParts ? (previewChapters[previewChapters.length - 1]?.partTitle || undefined) : undefined;
    setPreviewChapters(prev => [...prev, {
      chapterNumber: prev.length + 1,
      title: `第${prev.length + 1}章`,
      startPage: lastEnd + 1,
      endPage: previewTotalPages,
      sortOrder: prev.length,
      partTitle: lastPartTitle,
    }]);
  };

  // 篇管理：先建立篇，再勾選章節歸屬
  const [editPartIdx, setEditPartIdx] = useState<string | null>(null); // 當前正在編輯的篇名（string）
  const [editPartTitle, setEditPartTitle] = useState('');
  // 篇列表（獨立 state，讓新增篇能持久存在）
  const [parts, setParts] = useState<string[]>([]);
  // 新增篇的 state
  const [showAddPart, setShowAddPart] = useState(false);
  const [newPartName, setNewPartName] = useState('');
  // OCR 相關 state（截圖貼上篇名）
  const [ocrEditImage, setOcrEditImage] = useState<string | null>(null); // 待編輯的截圖 data URL
  const [ocrTargetField, setOcrTargetField] = useState<'newPart' | string | null>(null); // 目標欄位
  const ocrMutation = trpc.smartBookMarkdown.ocrImage.useMutation();

  const savePartTitle = (idx: number) => {
    setPreviewChapters(prev => prev.map((ch, i) => i === idx ? { ...ch, partTitle: editPartTitle.trim() || undefined } : ch));
    setEditPartIdx(null);
  };

  // 從剪貼簿讀取圖片並觸發 OCR 流程
  const handlePartNamePaste = (e: React.ClipboardEvent<HTMLInputElement>, targetField: 'newPart' | string) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        e.preventDefault();
        const blob = items[i].getAsFile();
        if (!blob) return;
        compressImage(blob, 1920, 0.8).then((dataUrl) => {
          setOcrEditImage(dataUrl);
          setOcrTargetField(targetField);
        }).catch(() => {
          const reader = new FileReader();
          reader.onload = (ev) => {
            setOcrEditImage(ev.target?.result as string);
            setOcrTargetField(targetField);
          };
          reader.readAsDataURL(blob);
        });
        return;
      }
    }
  };

  // OCR 完成後填入篇名
  const handleOcrConfirm = async (editedImageDataUrl: string) => {
    setOcrEditImage(null);
    try {
      const result = await ocrMutation.mutateAsync({ base64Image: editedImageDataUrl });
      const text = result.text.trim();
      if (ocrTargetField === 'newPart') {
        setNewPartName(text);
      } else if (ocrTargetField) {
        setEditPartTitle(text);
      }
    } catch {
      toast.error('OCR 識別失敗，請手動輸入');
    }
    setOcrTargetField(null);
  };

  // 取得所有已有的篇名列表（合併 parts state + previewChapters 的 partTitle）
  const existingParts = Array.from(new Set([
    ...parts,
    ...previewChapters.map(ch => ch.partTitle).filter(Boolean) as string[]
  ]));

  const removeChapter = (idx: number) => {
    setPreviewChapters(prev => prev.filter((_, i) => i !== idx).map((ch, i) => ({ ...ch, chapterNumber: i + 1, sortOrder: i })));
  };
  const moveChapter = (idx: number, dir: -1 | 1) => {
    setPreviewChapters(prev => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next.map((ch, i) => ({ ...ch, chapterNumber: i + 1, sortOrder: i }));
    });
  };

  const isLoading = converting || previewOutline.isPending || visualDetectOutline.isPending || startPreviewJobMutation.isPending || createPdfBookWithoutAi.isPending || !!previewJobId; // uploadTempPdf 已改用 /api/upload-smart-book-pdf REST endpoint；previewJobId 表示非同步 job 進行中

  // 輪詢書本狀態，等待文字提取完成後自動觸發 batchProcessBook
  const pendingBookQuery = trpc.smartBookAdmin.getById.useQuery(
    { id: pendingAutoBookId! },
    {
      enabled: !!pendingAutoBookId,
      refetchInterval: (query) => {
        const status = query.state.data?.book?.processingStatus;
        return (status === 'processing' || status === 'pending') ? 5000 : false;
      },
    }
  );
  useEffect(() => {
    if (!pendingAutoBookId) return;
    const status = pendingBookQuery.data?.book?.processingStatus;
    if (status === 'ready') {
      batchProcessAfterConfirm.mutate({
        bookId: pendingAutoBookId,
        difficulty: confirmDifficulty,
        questionsPerChapter: confirmQuestionsPerChapter,
      });
      setPendingAutoBookId(null);
    } else if (status === 'failed') {
      toast.error('文字提取失敗，無法自動處理');
      setPendingAutoBookId(null);
    }
  }, [pendingBookQuery.data?.book?.processingStatus, pendingAutoBookId]);

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className={step === 'preview' ? 'max-w-2xl w-[calc(100vw-2rem)] max-h-[90vh] flex flex-col overflow-hidden' : 'max-w-lg max-h-[90vh] flex flex-col overflow-hidden'}>
        <DialogHeader>
          <DialogTitle>
            {step === 'form' ? '上傳新書本' : `確認大綱—「${title}」（共 ${previewTotalPages} 頁）`}
          </DialogTitle>
        </DialogHeader>

        {step === 'form' && (
          <div className="flex-1 overflow-y-auto space-y-4 py-2 pr-1">
            {/* 內容類型選擇 */}
            <div>
              <Label className="text-sm font-medium">內容類型</Label>
              <div className="flex gap-2 mt-1">
                <button type="button" onClick={() => setUploadContentType("book")}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${
                    uploadContentType === "book" ? "bg-blue-600 text-white border-blue-600" : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                  }`}>📚 書本</button>
                <button type="button" onClick={() => setUploadContentType("handout")}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${
                    uploadContentType === "handout" ? "bg-purple-600 text-white border-purple-600" : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                  }`}>📋 講義</button>
              </div>
              <p className="text-xs text-gray-400 mt-1">
                {uploadContentType === "book" ? "書本：學生需輸入購書憑證才能使用" : "講義：學生需輸入學員編號才能使用"}
              </p>
            </div>
            <div>
              <Label className="text-sm">書名 *</Label>
              <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="輸入書名" className="mt-1" />
            </div>
            <div>
              <Label className="text-sm">作者</Label>
              <Input value={author} onChange={e => setAuthor(e.target.value)} placeholder="輸入作者" className="mt-1" />
            </div>
            <div>
              <Label className="text-sm">簡介</Label>
              <Textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="書本簡介..." className="mt-1 text-sm" rows={2} />
            </div>
            <div>
              <Label className="text-sm">PDF / Word 檔案 *</Label>
              <div className="mt-1 border-2 border-dashed border-gray-300 rounded-lg p-4 text-center cursor-pointer hover:border-blue-400 transition-colors"
                onClick={() => document.getElementById('pdf-upload-single')?.click()}>
                {pdfFile ? (
                  <div className="flex items-center justify-center gap-2 text-sm text-gray-700">
                    <FileText className="w-5 h-5 text-blue-500" />
                    <span>{pdfFile.name}</span>
                    <span className="text-gray-400">({(pdfFile.size / 1024 / 1024).toFixed(1)} MB)</span>
                  </div>
                ) : (
                  <div className="text-gray-400 text-sm">
                    <Upload className="w-8 h-8 mx-auto mb-2 opacity-50" />
                    <p>點擊選擇 PDF 或 Word 檔案</p>
                    <p className="text-xs mt-1">.pdf / .doc / .docx，Word 會自動轉換為 PDF</p>
                  </div>
                )}
              </div>
              <input id="pdf-upload-single" type="file" accept=".pdf,.doc,.docx" className="hidden"
                onChange={e => setPdfFile(e.target.files?.[0] || null)} />
            </div>
            {/* 目錄截圖貼上區域 */}
            <TocImagePasteSection
              tocImages={tocImages}
              setTocImages={setTocImages}
              analyzingToc={analyzingToc}
              setAnalyzingToc={setAnalyzingToc}
              tocAnalyzed={tocAnalyzed}
              setTocAnalyzed={setTocAnalyzed}
              structureLevel={structureLevel}
              onOutlineReady={(chapters) => {
                // 自動從 chapters 的 partTitle 建立篇列表
                const detectedParts: string[] = [];
                for (const ch of chapters) {
                  const pt = (ch as any).partTitle;
                  if (pt && !detectedParts.includes(pt)) detectedParts.push(pt);
                }
                if (detectedParts.length > 0) setParts(detectedParts);

                // 如果 PDF 已上傳（cachedPdfUrl 有值），只更新章名，保留書籤頁碼
                setPreviewChapters(prev => {
                  if (cachedPdfUrl && prev.length > 0) {
                    // PDF 已上傳：只更新章名和節名，保留書籤頁碼
                    return prev.map((ch, i) => {
                      const toc = chapters[i];
                      if (!toc) return ch;
                      return {
                        ...ch,
                        title: toc.title || ch.title,
                        sections: ch.sections && ch.sections.length > 0
                          ? ch.sections.map((sec, si) => {
                              const tocSec = toc.sections?.[si];
                              return tocSec ? { ...sec, title: tocSec.title || sec.title } : sec;
                            })
                          : toc.sections || ch.sections,
                      };
                    });
                  }
                  // PDF 尚未上傳：直接用辨識結果
                  return chapters;
                });

                if (cachedPdfUrl) {
                  toast.success(`✓ 已用貼圖辨識更新章名！共 ${chapters.length} 章`);
                } else if (detectedParts.length > 0) {
                  toast.success(`AI 已辨識 ${chapters.length} 章、${detectedParts.length} 篇，上傳 PDF 後將自動配合書籤換算頁碼`);
                } else {
                  toast.success(`AI 已辨識 ${chapters.length} 個章節大綱，上傳 PDF 後將自動配合書籤換算頁碼`);
                }
              }}
            />
            <div>
              <Label className="text-sm">封面圖片（選填）</Label>
              <div className="mt-1 flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => document.getElementById('cover-upload-single')?.click()}>
                  {coverFile ? coverFile.name : '選擇封面圖片'}
                </Button>
                {coverFile && <Button variant="ghost" size="sm" onClick={() => setCoverFile(null)}>移除</Button>}
              </div>
              <input id="cover-upload-single" type="file" accept="image/*" className="hidden"
                onChange={e => setCoverFile(e.target.files?.[0] || null)} />
            </div>

            {/* 分階段確認流程設定 */}
            <div className="border rounded-lg p-3 bg-blue-50 border-blue-200">
              <div className="mb-2">
                <p className="text-sm font-medium text-blue-800">📚 書本章節結構層級</p>
                <p className="text-xs text-blue-600 mt-0.5">AI 會自動偵測大綱，請先選擇結構層級供 AI 參考</p>
              </div>
              <div className="flex gap-2">
                {([2, 3, 4, 5] as const).map(level => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setStructureLevel(level)}
                    className={`flex-1 text-xs px-2 py-1.5 rounded border transition-colors text-left ${
                      structureLevel === level
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-blue-700 border-blue-300 hover:bg-blue-50'
                    }`}
                  >
                    <div className="font-bold">{level === 5 ? '解題書' : `${level} 層`}</div>
                    <div className="opacity-80 mt-0.5">
                      {level === 2 ? '章 → 節' : level === 3 ? '篇 → 章 → 節' : level === 4 ? '部 → 篇 → 章 → 節' : '部 → 主題 → 題型'}
                    </div>
                  </button>
                ))}
              </div>
              {/* AI 視覺辨識目錄選項 */}
              <div className="mt-3 border-t border-blue-200 pt-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium text-blue-800">👁️ AI 視覺辨識目錄</p>
                    <p className="text-xs text-blue-600 mt-0.5">截圖目錄頁讓 AI 直接「看」，不受書籤格式限制</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUseVisualDetect(v => !v)}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      useVisualDetect ? 'bg-blue-600' : 'bg-gray-300'
                    }`}
                  >
                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      useVisualDetect ? 'translate-x-6' : 'translate-x-1'
                    }`} />
                  </button>
                </div>
                {useVisualDetect && (
                  <div className="mt-2 flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-blue-700">掃描頁碼範圍：</span>
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-gray-500">第</span>
                      <input
                        type="number"
                        min={1}
                        value={visualScanStart}
                        onChange={e => setVisualScanStart(Math.max(1, parseInt(e.target.value) || 1))}
                        className="w-14 text-xs border rounded px-1.5 py-0.5 text-center"
                      />
                      <span className="text-xs text-gray-500">頁 到 第</span>
                      <input
                        type="number"
                        min={1}
                        value={visualScanEnd}
                        onChange={e => setVisualScanEnd(Math.max(1, parseInt(e.target.value) || 20))}
                        className="w-14 text-xs border rounded px-1.5 py-0.5 text-center"
                      />
                      <span className="text-xs text-gray-500">頁</span>
                    </div>
                    <span className="text-xs text-gray-400">（預設前 20 頁，可依目錄位置調整）</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {step === 'preview' && (
          <div className="flex-1 overflow-y-auto py-2 min-w-0 overflow-x-hidden">
            {/* 書名輸入（如果為空則顯示） */}
            {!title && (
              <div className="mb-3">
                <Label className="text-sm text-red-600">書名 *（必填）</Label>
                <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="輸入書名" className="mt-1 border-red-300" />
              </div>
            )}
            {tocAnalyzed && !cachedPdfUrl ? (
              <div className="text-sm mb-2 p-2 bg-blue-50 border border-blue-200 rounded">
                <p className="text-blue-800 font-medium">✓ AI 已辨識大綱，請確認章名和節是否正確。</p>
                <p className="text-blue-600 text-xs mt-0.5">頁碼尚未換算，返回修改後上傳 PDF 即可自動配對頁碼。</p>
              </div>
            ) : (
              <p className="text-sm text-gray-500 mb-2">AI 已偵測到以下章節結構，可直接修改標題和頁碼後確認建立。</p>
            )}
            {/* === 篇/部管理區（展開式，只在 structureLevel >= 3 時顯示） === */}
            {structureLevel >= 3 && (
              <div className={`mb-2 border rounded-lg p-2 ${structureLevel === 5 ? 'bg-orange-50 border-orange-200' : 'bg-indigo-50 border-indigo-200'}`}>
                <div className="flex items-center justify-between mb-1">
                  <span className={`text-xs font-bold ${structureLevel === 5 ? 'text-orange-700' : 'text-indigo-700'}`}>
                    {structureLevel === 5 ? '部管理（第N部分）' : '篇管理'}
                  </span>
                  <Button variant="ghost" size="sm" className={`h-6 text-xs px-2 ${structureLevel === 5 ? 'text-orange-600' : 'text-indigo-600'}`}
                    onClick={() => { setShowAddPart(true); setNewPartName(''); }}>
                    <Plus className="w-3 h-3 mr-1" />{structureLevel === 5 ? '新增部' : '新增篇'}
                  </Button>
                </div>
                {/* 已有篇/部列表 */}
                <div className="flex flex-wrap gap-1 mb-1">
                  {existingParts.map(pt => (
                    <div key={pt} className={`flex items-center gap-0.5 ${structureLevel === 5 ? 'bg-orange-100 border-orange-300' : 'bg-indigo-100 border-indigo-300'} border rounded px-2 py-0.5`}>
                      {editPartIdx === pt ? (
                        <>
                          <input
                            className="text-xs border rounded px-1 h-5 w-24"
                            value={editPartTitle}
                            onChange={e => setEditPartTitle(e.target.value)}
                            onPaste={e => handlePartNamePaste(e, pt)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') {
                                const newPt = editPartTitle.trim();
                                if (newPt && newPt !== pt) {
                                  setPreviewChapters(prev => prev.map(ch => ch.partTitle === pt ? { ...ch, partTitle: newPt } : ch));
                                  setParts(prev => prev.map(p => p === pt ? newPt : p));
                                }
                                setEditPartIdx(null);
                              }
                              if (e.key === 'Escape') setEditPartIdx(null);
                            }}
                            autoFocus
                          />
                          <button className={`${structureLevel === 5 ? 'text-orange-500 hover:text-orange-700' : 'text-indigo-500 hover:text-indigo-700'}`} onClick={() => {
                            const newPt = editPartTitle.trim();
                            if (newPt && newPt !== pt) {
                              setPreviewChapters(prev => prev.map(ch => ch.partTitle === pt ? { ...ch, partTitle: newPt } : ch));
                              setParts(prev => prev.map(p => p === pt ? newPt : p));
                            }
                            setEditPartIdx(null);
                          }}><CheckCircle className="w-3 h-3" /></button>
                        </>
                      ) : (
                        <>
                          <span className={`text-xs font-medium ${structureLevel === 5 ? 'text-orange-700' : 'text-indigo-700'}`}>{pt}</span>
                          <button className={`${structureLevel === 5 ? 'text-orange-400 hover:text-orange-600' : 'text-indigo-400 hover:text-indigo-600'} ml-0.5`} onClick={() => { setEditPartIdx(pt); setEditPartTitle(pt); }}><Pencil className="w-2.5 h-2.5" /></button>
                          <button className="text-red-400 hover:text-red-600 ml-0.5" onClick={() => {
                            setPreviewChapters(prev => prev.map(ch => ch.partTitle === pt ? { ...ch, partTitle: undefined } : ch));
                            setParts(prev => prev.filter(p => p !== pt));
                          }}><X className="w-2.5 h-2.5" /></button>
                        </>
                      )}
                    </div>
                  ))}
                  {existingParts.length === 0 && <span className={`text-xs ${structureLevel === 5 ? 'text-orange-400' : 'text-indigo-400'}`}>{structureLevel === 5 ? '尚未建立任何部，請點擊「新增部」' : '尚未建立任何篇，請點擊「新增篇」'}</span>}
                </div>
                {/* 新增篇輸入框 */}
                {showAddPart && (
                  <div className="flex items-center gap-1 mt-1">
                    <div className="relative flex-1">
                      <input
                        className="w-full text-xs border rounded px-2 py-1 h-7 pr-7"
                        value={newPartName}
                        onChange={e => setNewPartName(e.target.value)}
                        placeholder={structureLevel === 5 ? '輸入部名（如：第一部分 刑法總則），或 Ctrl+V 貼上截圖 OCR' : '輸入篇名，或 Ctrl+V 貼上截圖 OCR'}
                        onPaste={e => handlePartNamePaste(e, 'newPart')}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            const pt = newPartName.trim();
                            if (pt && !existingParts.includes(pt)) {
                              setParts(prev => [...prev, pt]);
                              toast.success(structureLevel === 5 ? `已建立部「${pt}」，請在下方主題中選擇歸屬部` : `已建立篇「${pt}」，請在下方章節中選擇歸屬篇`);
                            } else if (pt && existingParts.includes(pt)) {
                              toast.error(structureLevel === 5 ? `部「${pt}」已存在` : `篇「${pt}」已存在`);
                              return;
                            }
                            setShowAddPart(false);
                            setNewPartName('');
                          }
                          if (e.key === 'Escape') { setShowAddPart(false); setNewPartName(''); }
                        }}
                        autoFocus
                      />
                      {ocrMutation.isPending && ocrTargetField === 'newPart' && (
                        <Loader2 className={`absolute right-2 top-1.5 w-3 h-3 animate-spin ${structureLevel === 5 ? 'text-orange-400' : 'text-indigo-400'}`} />
                      )}
                    </div>
                    <Button size="sm" className="h-7 text-xs px-2" onClick={() => {
                      const pt = newPartName.trim();
                      if (pt && !existingParts.includes(pt)) {
                        setParts(prev => [...prev, pt]);
                        toast.success(structureLevel === 5 ? `已建立部「${pt}」，請在下方主題中選擇歸屬部` : `已建立篇「${pt}」，請在下方章節中選擇歸屬篇`);
                      } else if (pt && existingParts.includes(pt)) {
                        toast.error(structureLevel === 5 ? `部「${pt}」已存在` : `篇「${pt}」已存在`);
                        return;
                      }
                      setShowAddPart(false);
                      setNewPartName('');
                    }}>建立</Button>
                    <Button variant="ghost" size="sm" className="h-7 text-xs px-2" onClick={() => { setShowAddPart(false); setNewPartName(''); }}>取消</Button>
                  </div>
                )}
              </div>
            )}
            {/* 解題書模式：勾選父層說明 */}
            {structureLevel === 5 && (
              <div className="mb-2 p-2 bg-orange-50 border border-orange-200 rounded-lg text-xs text-orange-700">
                ✔ 勾選「主題」项目，系統將自動將同格式的項目全部勾選為父層（主題），未勾選的為子層（題型）
                {parentMarkers.size > 0 && <span className="ml-2 font-bold text-orange-600">已勾選 {parentMarkers.size} 個主題</span>}
              </div>
            )}
            {/* 新增中間層功能（篇→章→節 結構用） */}
            {structureLevel >= 3 && structureLevel < 5 && (
              <div className="mb-2 flex items-center gap-2">
                {!hasChapterLayer ? (
                  <Button variant="outline" size="sm" className="text-xs h-7 text-green-700 border-green-300 hover:bg-green-50"
                    onClick={() => setShowAddChapterLayer(true)}>
                    + 新增中間層（章）
                  </Button>
                ) : (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-green-700 font-medium">中間層：{chapterLayerName}</span>
                    <Button variant="outline" size="sm" className="text-xs h-7 text-blue-600 border-blue-300 hover:bg-blue-50"
                      onClick={autoAssignParts}>
                      ✨ 自動對應篇
                    </Button>
                    <Button variant="ghost" size="sm" className="text-xs h-7 text-gray-400"
                      onClick={() => { setHasChapterLayer(false); setPreviewChapters(prev => prev.map(ch => ({ ...ch, chapterTitle: undefined }))); }}>
                      移除中間層
                    </Button>
                  </div>
                )}
                {showAddChapterLayer && (
                  <div className="flex items-center gap-1 flex-1">
                    <span className="text-xs text-gray-500 shrink-0">層名稱：</span>
                    <input
                      className="flex-1 border rounded px-2 py-1 text-xs h-7"
                      placeholder="如：章、主題、大項..."
                      value={chapterLayerName}
                      onChange={e => setChapterLayerName(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          setHasChapterLayer(true);
                          setShowAddChapterLayer(false);
                          toast.success(`已新增「${chapterLayerName}」層，請在每個卡片填入${chapterLayerName}名`);
                        }
                        if (e.key === 'Escape') setShowAddChapterLayer(false);
                      }}
                      autoFocus
                    />
                    <Button size="sm" className="h-7 text-xs px-2" onClick={() => {
                      setHasChapterLayer(true);
                      setShowAddChapterLayer(false);
                      toast.success(`已新增「${chapterLayerName}」層，請在每個卡片填入${chapterLayerName}名`);
                    }}>OK</Button>
                    <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setShowAddChapterLayer(false)}>取消</Button>
                  </div>
                )}
              </div>
            )}
            <div className="max-h-96 overflow-y-auto overflow-x-hidden space-y-1 border rounded-lg p-2 bg-gray-50">
              {/* 解題書模式（structureLevel===5）：單一平鋪列表，每行都有勾選框 */}
              {structureLevel === 5 && (
                <div className="space-y-0.5">
                  {previewChapters.map((ch, i) => (
                    <div key={i}
                      className={`flex items-center gap-1.5 rounded px-2 py-1 cursor-pointer select-none ${
                        parentMarkers.has(i)
                          ? 'bg-orange-50 border border-orange-200'
                          : 'bg-white border border-transparent hover:bg-gray-50 pl-7'
                      }`}
                      onClick={() => toggleParentMarker(i)}
                    >
                      {parentMarkers.has(i) ? (
                        <span className="shrink-0 text-orange-500 text-base leading-none">☑</span>
                      ) : (
                        <span className="shrink-0 text-gray-300 text-base leading-none">☐</span>
                      )}
                      <span className={`flex-1 text-sm truncate min-w-0 ${
                        parentMarkers.has(i) ? 'font-bold text-orange-700' : 'text-gray-600'
                      }`}>{ch.title}</span>
                      <Button variant="ghost" size="icon" className="shrink-0 w-5 h-5 text-gray-400" onClick={e => { e.stopPropagation(); setEditingIdx(i); setEditTitle(ch.title); setEditStart(ch.startPage); setEditEnd(ch.endPage); }}><Pencil className="w-2.5 h-2.5" /></Button>
                      <Button variant="ghost" size="icon" className="shrink-0 w-5 h-5 text-red-300" onClick={e => { e.stopPropagation(); removeChapter(i); }}><Trash2 className="w-2.5 h-2.5" /></Button>
                    </div>
                  ))}
                </div>
              )}
              {/* 章節列表：統一顯示，每個章節可選擇歸屬篇 */}
              {structureLevel !== 5 && previewChapters.map((ch, i) => (
                <div key={i} className="bg-white rounded border">
                  <div className="px-3 py-2">
                    {editingIdx === i ? (
                      <div className="space-y-2">
                        <Input value={editTitle} onChange={e => setEditTitle(e.target.value)} className="text-sm h-7" placeholder="章節標題" />
                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-gray-500">起始頁</span>
                          <Input type="number" value={editStart} onChange={e => setEditStart(Number(e.target.value))} className="w-20 h-6 text-xs" />
                          <span className="text-gray-500">結束頁</span>
                          <Input type="number" value={editEnd} onChange={e => setEditEnd(Number(e.target.value))} className="w-20 h-6 text-xs" />
                          <Button size="sm" className="h-6 text-xs px-2" onClick={saveEdit}>儲存</Button>
                          <Button variant="ghost" size="sm" className="h-6 text-xs px-2" onClick={() => setEditingIdx(null)}>取消</Button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1">
                      {structureLevel !== 5 && (
                      <div className="flex items-center gap-1 min-w-0 overflow-hidden">
                        <span className="shrink-0 text-xs text-blue-600 font-bold w-5">{ch.chapterNumber}.</span>
                        <span className="flex-1 text-sm font-semibold truncate text-blue-800 min-w-0">{ch.title}</span>
                        {ch.sections && ch.sections.length > 0 && (
                          <span className="shrink-0 text-xs text-blue-400">{ch.sections.length}{structureLevel === 5 ? '題型' : '節'}</span>
                        )}
                        {ch.bookPageLabel ? (
                          <span className="shrink-0 text-xs bg-blue-100 text-blue-700 px-1 rounded whitespace-nowrap" title="目錄章節碼">{ch.bookPageLabel}</span>
                        ) : ch.startPage > 0 ? (
                          <span className="shrink-0 text-xs text-gray-400 whitespace-nowrap">p.{ch.startPage}–{ch.endPage}</span>
                        ) : (
                          <span className="shrink-0 text-xs text-amber-500 whitespace-nowrap">待換算</span>
                        )}
                        <Button variant="ghost" size="icon" className="shrink-0 w-6 h-6 text-gray-400" disabled={i === 0} onClick={() => moveChapter(i, -1)} title="上移"><ArrowUp className="w-3 h-3" /></Button>
                        <Button variant="ghost" size="icon" className="shrink-0 w-6 h-6 text-gray-400" disabled={i === previewChapters.length - 1} onClick={() => moveChapter(i, 1)} title="下移"><ArrowDown className="w-3 h-3" /></Button>
                        <Button variant="ghost" size="icon" className="shrink-0 w-6 h-6" onClick={() => { setEditingIdx(i); setEditTitle(ch.title); setEditStart(ch.startPage); setEditEnd(ch.endPage); }}><Pencil className="w-3 h-3" /></Button>
                        <Button variant="ghost" size="icon" className="shrink-0 w-6 h-6 text-red-400" onClick={() => removeChapter(i)}><Trash2 className="w-3 h-3" /></Button>
                      </div>
                      )}
                      {/* 中間層章名欄位（有 hasChapterLayer 時顯示） */}
                      {hasChapterLayer && structureLevel !== 5 && (
                        <div className="flex items-center gap-1 mt-1">
                          <span className="text-xs text-green-600 shrink-0">{chapterLayerName}：</span>
                          <input
                            className="flex-1 border rounded px-2 py-0.5 text-xs h-6 min-w-0"
                            placeholder={`輸入${chapterLayerName}名稱...`}
                            value={ch.chapterTitle || ''}
                            onChange={e => setPreviewChapters(prev => prev.map((c, ci) => ci === i ? { ...c, chapterTitle: e.target.value } : c))}
                          />
                        </div>
                      )}
                      </div>
                    )}
                  </div>
                  {/* 歸屬篇/部選擇（只在 structureLevel >= 3 且有已建立篇/部時顯示） */}
                  {structureLevel >= 3 && existingParts.length > 0 && (
                    <div className="px-3 pb-2 flex items-center gap-1">
                      <span className="text-xs text-gray-400 shrink-0">{structureLevel === 5 ? '歸屬部：' : '歸屬篇：'}</span>
                      <Select
                        value={ch.partTitle || '__none__'}
                        onValueChange={val => {
                          setPreviewChapters(prev => prev.map((c, ci) => ci === i ? { ...c, partTitle: val === '__none__' ? undefined : val } : c));
                        }}
                      >
                        <SelectTrigger className="h-6 text-xs flex-1 min-w-0">
                          <SelectValue placeholder={structureLevel === 5 ? '未分部' : '未分篇'} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">{structureLevel === 5 ? '未分部' : '未分篇'}</SelectItem>
                          {existingParts.map(pt => (
                            <SelectItem key={pt} value={pt}>{pt}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  {/* 節列表（有節時顯示） */}
                  {ch.sections && ch.sections.length > 0 && (
                    <div className="border-t bg-blue-50 px-3 py-1 space-y-0.5">
                      {ch.sections.map((sec, si) => (
                        <div key={si} className="py-0.5">
                          {editingSec && editingSec[0] === i && editingSec[1] === si ? (
                            <div className="space-y-1 py-1">
                              <Input value={editSecTitle} onChange={e => setEditSecTitle(e.target.value)} className="text-xs h-6" placeholder="節名稱" />
                              <div className="flex items-center gap-1 text-xs">
                                <span className="text-gray-500 shrink-0">起始頁</span>
                                <Input type="number" value={editSecStart} onChange={e => setEditSecStart(Number(e.target.value))} className="w-16 h-6 text-xs" />
                                <span className="text-gray-500 shrink-0">結束頁</span>
                                <Input type="number" value={editSecEnd} onChange={e => setEditSecEnd(Number(e.target.value))} className="w-16 h-6 text-xs" />
                                <Button size="sm" className="h-6 text-xs px-2" onClick={saveSecEdit}>儲存</Button>
                                <Button variant="ghost" size="sm" className="h-6 text-xs px-2" onClick={() => setEditingSec(null)}>取消</Button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1 overflow-hidden">
                              <span className="shrink-0 w-3" />
                              <span className="shrink-0 text-xs text-gray-400 w-5 text-right">{sec.sectionNumber}.</span>
                              <span className="flex-1 text-xs text-gray-700 truncate min-w-0">{sec.title}</span>
                              {(sec as any).bookPageLabel && <span className="shrink-0 text-xs bg-blue-100 text-blue-700 px-1 rounded whitespace-nowrap" title="目錄章節碼">{(sec as any).bookPageLabel}</span>}
                              {sec.startPage ? <span className="shrink-0 text-xs text-gray-400 whitespace-nowrap">p.{sec.startPage}{sec.endPage ? `–${sec.endPage}` : ''}</span> : <span className="shrink-0 text-xs text-amber-500 whitespace-nowrap">待換算</span>}
                              <Button variant="ghost" size="icon" className="shrink-0 w-5 h-5 text-gray-400 hover:text-blue-500"
                                onClick={() => { setEditingSec([i, si]); setEditSecTitle(sec.title); setEditSecStart(sec.startPage ?? 0); setEditSecEnd(sec.endPage ?? 0); }}>
                                <Pencil className="w-2.5 h-2.5" />
                              </Button>
                              <Button variant="ghost" size="icon" className="shrink-0 w-5 h-5 text-red-400 hover:text-red-600"
                                onClick={() => {
                                  setPreviewChapters(prev => prev.map((c, ci) => ci !== i ? c : {
                                    ...c,
                                    sections: (c.sections || []).filter((_, ssi) => ssi !== si).map((s, ni) => ({ ...s, sectionNumber: ni + 1 }))
                                  }));
                                }}>
                                <Trash2 className="w-2.5 h-2.5" />
                              </Button>
                            </div>
                          )}
                        </div>
                      ))}
                      {/* 新增節 + 貼圖辨識按鈕 */}
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" className="flex-1 h-6 text-xs text-blue-500 hover:text-blue-700 hover:bg-blue-100"
                          onClick={() => {
                            const newSec: OutlineSection = {
                              sectionNumber: (ch.sections?.length ?? 0) + 1,
                              title: `第${(ch.sections?.length ?? 0) + 1}節`,
                              startPage: undefined, endPage: undefined, sortOrder: (ch.sections?.length ?? 0)
                            };
                            setPreviewChapters(prev => prev.map((c, ci) => ci !== i ? c : {
                              ...c, sections: [...(c.sections || []), newSec]
                            }));
                            setEditingSec([i, (ch.sections?.length ?? 0)]);
                            setEditSecTitle(`第${(ch.sections?.length ?? 0) + 1}節`);
                            setEditSecStart(0); setEditSecEnd(0);
                          }}>
                          <Plus className="w-3 h-3 mr-1" />新增節
                        </Button>
                        <Button variant="ghost" size="sm" className="flex-1 h-6 text-xs text-purple-500 hover:text-purple-700 hover:bg-purple-50"
                          onClick={() => setQuickSecCount(prev => ({ ...prev, [i]: 'paste' }))}>
                          📷 貼圖辨識
                        </Button>
                      </div>
                    </div>
                  )}
                  {/* 節列表為空時，顯示「新增節 + 貼圖辨識」按鈕 */}
                  {(!ch.sections || ch.sections.length === 0) && (
                    <div className="border-t px-3 py-1 flex gap-1">
                      <Button variant="ghost" size="sm" className="flex-1 h-6 text-xs text-gray-400 hover:text-blue-500 hover:bg-blue-50"
                        onClick={() => {
                          const newSec: OutlineSection = {
                            sectionNumber: 1, title: '第一節',
                            startPage: undefined, endPage: undefined, sortOrder: 0
                          };
                          setPreviewChapters(prev => prev.map((c, ci) => ci !== i ? c : {
                            ...c, sections: [newSec]
                          }));
                          setEditingSec([i, 0]);
                          setEditSecTitle('第一節');
                          setEditSecStart(0); setEditSecEnd(0);
                        }}>
                        <Plus className="w-3 h-3 mr-1" />新增節
                      </Button>
                      <Button variant="ghost" size="sm" className="flex-1 h-6 text-xs text-purple-500 hover:text-purple-700 hover:bg-purple-50"
                        onClick={() => setQuickSecCount(prev => ({ ...prev, [i]: 'paste' }))}>
                        📷 貼圖辨識
                      </Button>
                    </div>
                  )}
                  {/* 貼圖辨識區塊 */}
                  {quickSecCount[i] === 'paste' && (
                    <OutlineImagePasteZone
                      chapterTitle={ch.title}
                      chapterIdx={i}
                      onClose={() => setQuickSecCount(prev => { const n = {...prev}; delete n[i]; return n; })}
                      onSections={(secs) => {
                        setPreviewChapters(prev => prev.map((c, ci) => ci !== i ? c : { ...c, sections: secs }));
                        setQuickSecCount(prev => { const n = {...prev}; delete n[i]; return n; });
                      }}
                    />
                  )}
                </div>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <Button variant="outline" size="sm" className="flex-1" onClick={addChapter}>
                <Plus className="w-3 h-3 mr-1" />新增章節
              </Button>
              <Button variant="outline" size="sm" className="flex-1 text-purple-600 border-purple-300 hover:bg-purple-50"
                onClick={() => setShowChapterPaste(v => !v)}>
                📷 貼圖辨識章
              </Button>
            </div>
            {/* 貼圖辨識章區塊 */}
            {showChapterPaste && (
              <ChapterImagePasteZone
                onClose={() => setShowChapterPaste(false)}
                onChapters={(chapters) => {
                  setPreviewChapters(chapters);
                  setShowChapterPaste(false);
                  toast.success(`辨識到 ${chapters.length} 個章節`);
                }}
              />
            )}
            {/* 確認大綱後自動處理選項（已移至後台操作） */}
          </div>
        )}

        {/* OCR 截圖編輯對話框 */}
        {ocrEditImage && (
          <ImageEditDialog
            open={!!ocrEditImage}
            onOpenChange={(open) => { if (!open) setOcrEditImage(null); }}
            imageUrl={ocrEditImage}
            pageNumber={1}
            onConfirm={handleOcrConfirm}
          />
        )}
        <DialogFooter>
          {step === 'form' ? (
            <>
              <Button variant="ghost" onClick={handleClose}>取消</Button>
              {/* 如果已貼圖辨識，可直接預覽大綱（不需先上傳 PDF，有無 PDF 都可預覽） */}
              {tocAnalyzed && (
                <Button variant="outline" onClick={() => {
                  if (!title) { toast.error('請先輸入書名'); return; }
                  setStep('preview');
                }} disabled={!title}>
                  <><CheckCircle className="w-4 h-4 mr-1" />預覽辨識結果（{previewChapters.length} 章）</>
                </Button>
              )}
              <Button
                variant="outline"
                onClick={() => setConfirmPdfOnlyUpload(true)}
                disabled={!pdfFile || !title || isLoading || uploadAndAutoProcess.isPending}
              >
                {(converting || createPdfBookWithoutAi.isPending) ? (
                  <><Loader2 className="w-4 h-4 animate-spin mr-1" />{uploadProgress || '正在建立書本...'}</>
                ) : (
                  <><Upload className="w-4 h-4 mr-1" />只上傳 PDF（不跑 AI）</>
                )}
              </Button>
              <Button onClick={handlePreview} disabled={!pdfFile || !title || isLoading || uploadAndAutoProcess.isPending}>
                {(isLoading || uploadAndAutoProcess.isPending) ? (
                  <><Loader2 className="w-4 h-4 animate-spin mr-1" />{converting ? (uploadProgress || 'Word 轉換中...') : uploadProgress || (useVisualDetect ? 'AI 視覺辨識中...' : 'AI 偵測大綱中...')}</>
                ) : tocAnalyzed ? (
                  <><Sparkles className="w-4 h-4 mr-1" />上傳 PDF 換算頁碼</>
                ) : useVisualDetect ? (
                  <><span className="mr-1">👁️</span>AI 視覺辨識目錄→確認大綱</>
                ) : (
                  <><Sparkles className="w-4 h-4 mr-1" />下一步：AI 偵測大綱</>
                )}
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setStep('form')}>返回修改</Button>
              {/* 貼圖辨識且尚未上傳PDF時，顯示「返回上傳PDF」按鈕 */}
              {tocAnalyzed && !cachedPdfUrl && (
                <Button variant="outline" className="text-blue-600 border-blue-300 hover:bg-blue-50"
                  onClick={() => setStep('form')}>
                  <><Sparkles className="w-4 h-4 mr-1" />返回上傳 PDF 換算頁碼</>
                </Button>
              )}
              <Button
                onClick={handleConfirm}
                disabled={previewChapters.length === 0 || uploadWithOutline.isPending || !title.trim()}
              >
                {uploadWithOutline.isPending
                  ? <><Loader2 className="w-4 h-4 animate-spin mr-1" />建立中...</>
                  : <><CheckCircle className="w-4 h-4 mr-1" />確認建立（{previewChapters.length} 個章節）</>}
              </Button>
            </>
          )}
        </DialogFooter>
        <AlertDialog open={confirmPdfOnlyUpload} onOpenChange={setConfirmPdfOnlyUpload}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>只建立 PDF 書本？</AlertDialogTitle>
              <AlertDialogDescription>
                這會立刻上傳 PDF 並建立書本，不執行 AI 偵測大綱。上傳後系統會自動拆頁，完成後學生即可用頁碼跳頁瀏覽。之後可隨時在書本管理補充章節結構。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={converting || createPdfBookWithoutAi.isPending}>取消</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  setConfirmPdfOnlyUpload(false);
                  handleCreatePdfOnlyBook();
                }}
                disabled={converting || createPdfBookWithoutAi.isPending}
              >
                確認上傳 PDF
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}

// ===== 合併多 PDF 對話框 =====
export function MergePdfsDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const utils = trpc.useUtils();
  type PdfItem = {
    file: File;
    chapters: OutlineChapter[];
    totalPages: number;
    detectedTitle: string;
    error?: string;
    loading: boolean;
  };

  const [step, setStep] = useState<'upload' | 'preview'>('upload');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [description, setDescription] = useState('');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [pdfItems, setPdfItems] = useState<PdfItem[]>([]);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [editingPdfIdx, setEditingPdfIdx] = useState<number | null>(null);
  const [editingChIdx, setEditingChIdx] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editStart, setEditStart] = useState(0);
  const [editEnd, setEditEnd] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);

  const previewMerge = trpc.smartBookAdmin.previewMergeOutline.useMutation({
    onSuccess: (data) => {
      setPdfItems(prev => prev.map((item, i) => {
        const info = data.pdfs[i];
        if (!info) return item;
        return {
          ...item,
          totalPages: info.totalPages,
          detectedTitle: info.detectedTitle,
          chapters: info.chapters.map((ch, ci) => ({ ...ch, sortOrder: ci })),
          error: info.error,
          loading: false,
        };
      }));
      setStep('preview');
      setPreviewLoading(false);
    },
    onError: (err) => { toast.error('大綱偵測失敗：' + err.message); setPreviewLoading(false); },
  });

  const mergePdfsUpload = trpc.smartBookAdmin.mergePdfsUpload.useMutation({
    onSuccess: (data) => {
      utils.smartBookAdmin.list.invalidate();
      toast.success(`合併建立成功！共 ${data.totalPages} 頁，${data.chapterCount} 個章節。`);
      handleClose();
    },
    onError: (err) => toast.error('建立失敗：' + err.message),
  });

  const handleClose = () => {
    setStep('upload'); setTitle(''); setAuthor(''); setDescription('');
    setCoverFile(null); setPdfItems([]); setEditingPdfIdx(null); setEditingChIdx(null);
    onClose();
  };

  const handleFilesAdded = (files: FileList | null) => {
    if (!files) return;
    const newItems: PdfItem[] = Array.from(files).map(f => ({
      file: f, chapters: [], totalPages: 0, detectedTitle: f.name.replace(/\.pdf$/i, ''), loading: false,
    }));
    setPdfItems(prev => [...prev, ...newItems]);
  };

  const handlePreview = async () => {
    if (pdfItems.length === 0 || !title) return;
    setPreviewLoading(true);
    try {
      const pdfs = await Promise.all(pdfItems.map(async (item) => {
        const { base64, fileName } = await fileToBase64(item.file);
        return { pdfBase64: base64, fileName };
      }));
      previewMerge.mutate({ pdfs });
    } catch (err: any) {
      toast.error('轉換失敗：' + err.message);
      setPreviewLoading(false);
    }
  };

  const handleConfirm = async () => {
    let coverBase64: string | undefined;
    let coverFileName: string | undefined;
    if (coverFile) {
      const buf = await coverFile.arrayBuffer();
      coverBase64 = btoa(new Uint8Array(buf).reduce((d, b) => d + String.fromCharCode(b), ''));
      coverFileName = coverFile.name;
    }
    const pdfs = await Promise.all(pdfItems.map(async (item) => {
      const { base64, fileName } = await fileToBase64(item.file);
      return {
        pdfBase64: base64, fileName,
        chapters: item.chapters.map(ch => ({ title: ch.title, startPage: ch.startPage, endPage: ch.endPage })),
      };
    }));
    mergePdfsUpload.mutate({ title, author, description, coverBase64, coverFileName, pdfs });
  };

  // 拖拉排序
  const handleDragStart = (e: React.DragEvent, idx: number) => { e.dataTransfer.setData('text/plain', String(idx)); };
  const handleDrop = (e: React.DragEvent, targetIdx: number) => {
    e.preventDefault();
    const srcIdx = parseInt(e.dataTransfer.getData('text/plain'));
    if (srcIdx === targetIdx) return;
    setPdfItems(prev => {
      const arr = [...prev];
      const [moved] = arr.splice(srcIdx, 1);
      arr.splice(targetIdx, 0, moved);
      return arr;
    });
    setDragOverIdx(null);
  };

  const saveChEdit = (pdfIdx: number, chIdx: number) => {
    setPdfItems(prev => prev.map((item, pi) => pi !== pdfIdx ? item : {
      ...item,
      chapters: item.chapters.map((ch, ci) => ci !== chIdx ? ch : { ...ch, title: editTitle, startPage: editStart, endPage: editEnd }),
    }));
    setEditingPdfIdx(null); setEditingChIdx(null);
  };

  const addChapterToPdf = (pdfIdx: number) => {
    setPdfItems(prev => prev.map((item, pi) => pi !== pdfIdx ? item : {
      ...item,
      chapters: [...item.chapters, {
        chapterNumber: item.chapters.length + 1,
        title: `第${item.chapters.length + 1}章`,
        startPage: item.chapters.length > 0 ? item.chapters[item.chapters.length - 1].endPage + 1 : 1,
        endPage: item.totalPages || 1,
        sortOrder: item.chapters.length,
      }],
    }));
  };

  const removeChapterFromPdf = (pdfIdx: number, chIdx: number) => {
    setPdfItems(prev => prev.map((item, pi) => pi !== pdfIdx ? item : {
      ...item,
      chapters: item.chapters.filter((_, ci) => ci !== chIdx).map((ch, ci) => ({ ...ch, chapterNumber: ci + 1, sortOrder: ci })),
    }));
  };

  const totalChapters = pdfItems.reduce((s, item) => s + item.chapters.length, 0);

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {step === 'upload' ? '合併多個 PDF 成一本書' : `確認大綱—「${title}」`}
          </DialogTitle>
        </DialogHeader>

        {step === 'upload' && (
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-sm">書名 *</Label>
                <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="輸入書名" className="mt-1" />
              </div>
              <div>
                <Label className="text-sm">作者</Label>
                <Input value={author} onChange={e => setAuthor(e.target.value)} placeholder="輸入作者" className="mt-1" />
              </div>
            </div>
            <div>
              <Label className="text-sm">簡介</Label>
              <Textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="書本簡介..." className="mt-1 text-sm" rows={2} />
            </div>
            <div>
              <Label className="text-sm">封面圖片（選填）</Label>
              <div className="mt-1 flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => document.getElementById('cover-upload-merge')?.click()}>
                  {coverFile ? coverFile.name : '選擇封面'}
                </Button>
                {coverFile && <Button variant="ghost" size="sm" onClick={() => setCoverFile(null)}>移除</Button>}
              </div>
              <input id="cover-upload-merge" type="file" accept="image/*" className="hidden" onChange={e => setCoverFile(e.target.files?.[0] || null)} />
            </div>
            <div>
              <Label className="text-sm">PDF / Word 檔案（可多選）</Label>
              <div className="mt-1 border-2 border-dashed border-blue-200 rounded-lg p-4 text-center cursor-pointer hover:border-blue-400 bg-blue-50/30"
                onClick={() => document.getElementById('pdf-upload-merge')?.click()}>
                <Upload className="w-8 h-8 mx-auto mb-1 text-blue-400" />
                <p className="text-sm text-blue-600">點擊選擇多個 PDF / Word 檔案</p>
                <p className="text-xs text-gray-400 mt-1">每個檔案將自動偵測章節，可後續拖拉排序</p>
              </div>
              <input id="pdf-upload-merge" type="file" accept=".pdf,.doc,.docx" multiple className="hidden"
                onChange={e => handleFilesAdded(e.target.files)} />
            </div>
            {pdfItems.length > 0 && (
              <div className="space-y-1 max-h-48 overflow-y-auto">
                <p className="text-xs text-gray-500 mb-1">已選擇 {pdfItems.length} 個檔案（可拖拉排序）：</p>
                {pdfItems.map((item, i) => (
                  <div key={i}
                    draggable
                    onDragStart={e => handleDragStart(e, i)}
                    onDragOver={e => { e.preventDefault(); setDragOverIdx(i); }}
                    onDrop={e => handleDrop(e, i)}
                    onDragLeave={() => setDragOverIdx(null)}
                    className={`flex items-center gap-2 bg-white border rounded px-3 py-2 cursor-grab ${dragOverIdx === i ? 'border-blue-400 bg-blue-50' : ''}`}>
                    <GripVertical className="w-4 h-4 text-gray-300" />
                    <span className="text-xs text-gray-400 w-5">{i + 1}.</span>
                    <FileText className="w-4 h-4 text-blue-400" />
                    <span className="flex-1 text-sm truncate">{item.file.name}</span>
                    <span className="text-xs text-gray-400">{(item.file.size / 1024 / 1024).toFixed(1)} MB</span>
                    <Button variant="ghost" size="icon" className="w-6 h-6 text-red-400" onClick={() => setPdfItems(prev => prev.filter((_, pi) => pi !== i))}>
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {step === 'preview' && (
          <div className="py-2">
            <p className="text-sm text-gray-500 mb-3">AI 已偵測每個 PDF 的章節，可修改標題和頁碼。拖拉檔案列表可調整順序。</p>
            <div className="max-h-96 overflow-y-auto space-y-3">
              {pdfItems.map((item, pi) => (
                <div key={pi} className="border rounded-lg p-3 bg-gray-50">
                  <div className="flex items-center gap-2 mb-2">
                    <FileText className="w-4 h-4 text-blue-500" />
                    <span className="text-sm font-medium flex-1 truncate">{item.file.name}</span>
                    <span className="text-xs text-gray-400">{item.totalPages} 頁</span>
                    {item.error && <span className="text-xs text-red-500">偵測失敗</span>}
                  </div>
                  <div className="space-y-1 pl-2">
                    {item.chapters.map((ch, ci) => (
                      <div key={ci} className="bg-white rounded border px-2 py-1.5">
                        {editingPdfIdx === pi && editingChIdx === ci ? (
                          <div className="space-y-1">
                            <Input value={editTitle} onChange={e => setEditTitle(e.target.value)} className="text-sm h-7" />
                            <div className="flex items-center gap-2 text-xs">
                              <span className="text-gray-500">起</span>
                              <Input type="number" value={editStart} onChange={e => setEditStart(Number(e.target.value))} className="w-16 h-6 text-xs" />
                              <span className="text-gray-500">結</span>
                              <Input type="number" value={editEnd} onChange={e => setEditEnd(Number(e.target.value))} className="w-16 h-6 text-xs" />
                              <Button size="sm" className="h-6 text-xs px-2" onClick={() => saveChEdit(pi, ci)}>儲存</Button>
                              <Button variant="ghost" size="sm" className="h-6 text-xs px-2" onClick={() => { setEditingPdfIdx(null); setEditingChIdx(null); }}>取消</Button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-gray-400 w-5">{ch.chapterNumber}.</span>
                            <span className="flex-1 text-sm truncate">{ch.title}</span>
                            <span className="text-xs text-gray-400 whitespace-nowrap">
                              {ch.tocCode ? `${ch.tocCode}（PDF ${ch.startPage}–${ch.endPage}）` : `p.${ch.startPage}–${ch.endPage}`}
                            </span>
                            <Button variant="ghost" size="icon" className="w-6 h-6" onClick={() => { setEditingPdfIdx(pi); setEditingChIdx(ci); setEditTitle(ch.title); setEditStart(ch.startPage); setEditEnd(ch.endPage); }}>
                              <Pencil className="w-3 h-3" />
                            </Button>
                            <Button variant="ghost" size="icon" className="w-6 h-6 text-red-400" onClick={() => removeChapterFromPdf(pi, ci)}>
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                    <Button variant="outline" size="sm" className="w-full h-7 text-xs mt-1" onClick={() => addChapterToPdf(pi)}>
                      <Plus className="w-3 h-3 mr-1" />新增章節
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <DialogFooter>
          {step === 'upload' ? (
            <>
              <Button variant="ghost" onClick={handleClose}>取消</Button>
              <Button onClick={handlePreview} disabled={pdfItems.length === 0 || !title || previewLoading || previewMerge.isPending}>
                {(previewLoading || previewMerge.isPending) ? <><Loader2 className="w-4 h-4 animate-spin mr-1" />AI 偵測中...</> : <><Sparkles className="w-4 h-4 mr-1" />AI 偵測大綱（{pdfItems.length} 個檔案）</>}
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setStep('upload')}>返回修改</Button>
              <Button onClick={handleConfirm} disabled={totalChapters === 0 || mergePdfsUpload.isPending}>
                {mergePdfsUpload.isPending ? <><Loader2 className="w-4 h-4 animate-spin mr-1" />合併建立中...</> : <><CheckCircle className="w-4 h-4 mr-1" />確認合併（{totalChapters} 個章節）</>}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ===== 書本編輯器（分割畫面） =====
