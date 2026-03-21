import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { AdminNavbar } from "@/components/AdminNavbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  Plus, Pencil, Trash2, BookOpen, FileText, MessageSquare,
  ChevronUp, ChevronDown, Eye, EyeOff, Settings, GripVertical,
  CheckCircle, Circle, AlertCircle, Coins, Sparkles, Loader2,
} from "lucide-react";
import { useLocation, useParams } from "wouter";

type QAType = "case_study" | "question" | "notice";

interface Option {
  label: string;
  text: string;
  isCorrect: boolean;
}

interface UnitQA {
  id: number;
  qaType: QAType;
  pageRef: number | null;
  caseLabel: string | null;
  displayText: string;
  questionText: string | null;
  options: Option[] | null;
  correctAnswer: string | null;
  explanation: string | null;
  sortOrder: number;
  isActive: number;
  chapterId: number | null;
}

const QA_TYPE_LABELS: Record<QAType, { label: string; icon: any; color: string }> = {
  case_study: { label: "案例學習", icon: BookOpen, color: "bg-blue-100 text-blue-700 border-blue-200" },
  question: { label: "互動問答", icon: MessageSquare, color: "bg-green-100 text-green-700 border-green-200" },
  notice: { label: "提示說明", icon: AlertCircle, color: "bg-yellow-100 text-yellow-700 border-yellow-200" },
};

const DEFAULT_OPTIONS: Option[] = [
  { label: "A", text: "", isCorrect: false },
  { label: "B", text: "", isCorrect: false },
  { label: "C", text: "", isCorrect: false },
  { label: "D", text: "", isCorrect: false },
];

export default function AdminSmartBookUnitQA() {
  const [location] = useLocation();
  const routeParams = useParams<{ bookId?: string }>();
  const queryParams = new URLSearchParams(location.split("?")[1] || "");
  // 支援路徑參數 /admin/smart-book-unit-qa/:bookId 和 query string ?bookId=xxx
  const bookId = parseInt(routeParams.bookId || queryParams.get("bookId") || "0");
  const bookTitle = decodeURIComponent(queryParams.get("title") || "");

  const [selectedChapterId, setSelectedChapterId] = useState<number | undefined>(undefined);
  const [showEditor, setShowEditor] = useState(false);
  const [editingQA, setEditingQA] = useState<UnitQA | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  // 表單狀態
  const [form, setForm] = useState({
    qaType: "question" as QAType,
    pageRef: "",
    caseLabel: "",
    displayText: "",
    questionText: "",
    options: DEFAULT_OPTIONS.map(o => ({ ...o })),
    correctAnswer: "",
    explanation: "",
    sortOrder: 0,
    isActive: true,
  });

  // 書本設定
  const [settingsForm, setSettingsForm] = useState({
    initialCredits: 30,
    verifyBonusCredits: 1,
    questionCost: 1,
    challengeEnabled: true,
    challengeQuestionCount: 5,
    challengeRewardCredits: 3,
    chapterVerifyEnabled: true,
  });

  const { data: chaptersData } = trpc.smartBookStudent.getChapters.useQuery(
    { bookId },
    { enabled: bookId > 0 }
  );
  const chapters = chaptersData?.chapters ?? [];

  const { data: qaList, refetch } = trpc.smartBookLearningAdmin.listUnitQA.useQuery(
    { bookId, chapterId: selectedChapterId },
    { enabled: bookId > 0 }
  );

  const { data: settings, refetch: refetchSettings } = trpc.smartBookLearningAdmin.getSettings.useQuery(
    { bookId },
    { enabled: bookId > 0, onSuccess: (data: any) => {
      setSettingsForm({
        initialCredits: data.initialCredits,
        verifyBonusCredits: data.verifyBonusCredits,
        questionCost: data.questionCost,
        challengeEnabled: data.challengeEnabled === 1,
        challengeQuestionCount: data.challengeQuestionCount,
        challengeRewardCredits: data.challengeRewardCredits,
        chapterVerifyEnabled: data.chapterVerifyEnabled === 1,
      });
    }}
  );

  const createMutation = trpc.smartBookLearningAdmin.createUnitQA.useMutation({
    onSuccess: () => { toast.success("已新增"); setShowEditor(false); refetch(); },
    onError: (e) => toast.error("新增失敗：" + e.message),
  });

  const updateMutation = trpc.smartBookLearningAdmin.updateUnitQA.useMutation({
    onSuccess: () => { toast.success("已更新"); setShowEditor(false); setEditingQA(null); refetch(); },
    onError: (e) => toast.error("更新失敗：" + e.message),
  });

  const deleteMutation = trpc.smartBookLearningAdmin.deleteUnitQA.useMutation({
    onSuccess: () => { toast.success("已刪除"); refetch(); },
    onError: (e) => toast.error("刪除失敗：" + e.message),
  });

  const updateSettingsMutation = trpc.smartBookLearningAdmin.updateSettings.useMutation({
    onSuccess: () => { toast.success("設定已儲存"); setShowSettings(false); refetchSettings(); },
    onError: (e) => toast.error("儲存失敗：" + e.message),
  });

  // AI 自動備課
  const [showAutoGenDialog, setShowAutoGenDialog] = useState(false);
  const [autoGenReplaceExisting, setAutoGenReplaceExisting] = useState(false);
  const [autoGenPolling, setAutoGenPolling] = useState(false);
  const autoGenMutation = trpc.smartBookLearningAdmin.autoGenerateUnitQA.useMutation({
    onSuccess: (data: any) => {
      toast.success(data.message || `AI 備課任務已啟動！正在為 ${data.chaptersCount} 個章節生成學習腳本，請稍後刷新頁面查看結果。`);
      setShowAutoGenDialog(false);
      // 啟動輪詢：每 5 秒自動刷新一次，最多 12 次（1 分鐘）
      setAutoGenPolling(true);
      let pollCount = 0;
      const pollInterval = setInterval(() => {
        pollCount++;
        refetch();
        if (pollCount >= 12) {
          clearInterval(pollInterval);
          setAutoGenPolling(false);
          toast.success('AI 備課完成！請查看生成的學習項目。');
        }
      }, 5000);
    },
    onError: (e: any) => toast.error("AI 備課失敗：" + e.message),
  });

  const openCreate = () => {
    setEditingQA(null);
    setForm({
      qaType: "question",
      pageRef: "",
      caseLabel: "",
      displayText: "",
      questionText: "",
      options: DEFAULT_OPTIONS.map(o => ({ ...o })),
      correctAnswer: "",
      explanation: "",
      sortOrder: (qaList?.length || 0) * 10,
      isActive: true,
    });
    setShowEditor(true);
  };

  const openEdit = (qa: UnitQA) => {
    setEditingQA(qa);
    setForm({
      qaType: qa.qaType,
      pageRef: qa.pageRef?.toString() || "",
      caseLabel: qa.caseLabel || "",
      displayText: qa.displayText,
      questionText: qa.questionText || "",
      options: qa.options ? qa.options.map(o => ({ ...o })) : DEFAULT_OPTIONS.map(o => ({ ...o })),
      correctAnswer: qa.correctAnswer || "",
      explanation: qa.explanation || "",
      sortOrder: qa.sortOrder,
      isActive: qa.isActive === 1,
    });
    setShowEditor(true);
  };

  const handleSave = () => {
    if (!form.displayText.trim()) {
      toast.error("請填寫顯示文字");
      return;
    }
    if (form.qaType === "question") {
      if (!form.questionText.trim()) { toast.error("請填寫問題文字"); return; }
      if (!form.correctAnswer) { toast.error("請選擇正確答案"); return; }
      const hasEmptyOption = form.options.some(o => !o.text.trim());
      if (hasEmptyOption) { toast.error("請填寫所有選項內容"); return; }
    }

    const payload = {
      bookId,
      chapterId: selectedChapterId,
      qaType: form.qaType,
      pageRef: form.pageRef ? parseInt(form.pageRef) : undefined,
      caseLabel: form.caseLabel || undefined,
      displayText: form.displayText,
      questionText: form.qaType === "question" ? form.questionText : undefined,
      options: form.qaType === "question" ? form.options : undefined,
      correctAnswer: form.qaType === "question" ? form.correctAnswer : undefined,
      explanation: form.qaType === "question" ? form.explanation : undefined,
      sortOrder: form.sortOrder,
    };

    if (editingQA) {
      updateMutation.mutate({ id: editingQA.id, ...payload, isActive: form.isActive });
    } else {
      createMutation.mutate(payload);
    }
  };

  const handleSaveSettings = () => {
    updateSettingsMutation.mutate({ bookId, ...settingsForm });
  };

  if (!bookId) {
    return (
      <div className="min-h-screen bg-gray-50">
        <AdminNavbar />
        <div className="flex items-center justify-center py-32 text-gray-400">
          <AlertCircle className="w-6 h-6 mr-2" />請從書本管理頁面進入
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <AdminNavbar />
      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* 標題 */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">單元互動QA備課</h1>
            <p className="text-gray-500 mt-1 text-sm">
              {bookTitle ? `《${bookTitle}》` : `書本 #${bookId}`}
              　設計案例學習、互動問答、提示說明，學生用按鈕互動學習
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowSettings(true)}>
              <Settings className="w-4 h-4 mr-1" />書本設定
            </Button>
            <Button
              variant="outline" size="sm"
              onClick={() => setShowAutoGenDialog(true)}
              className="border-purple-300 text-purple-700 hover:bg-purple-50"
            >
              <Sparkles className="w-4 h-4 mr-1" />AI 自動備課
            </Button>
            <Button size="sm" onClick={openCreate}>
              <Plus className="w-4 h-4 mr-1" />新增項目
            </Button>
          </div>
        </div>

        {/* 章節篩選 */}
        <div className="bg-white rounded-xl border border-gray-200 p-4 mb-4 flex items-center gap-3">
          <span className="text-sm text-gray-600 whitespace-nowrap">篩選章節：</span>
          <Select
            value={selectedChapterId?.toString() || "all"}
            onValueChange={(v) => setSelectedChapterId(v === "all" ? undefined : parseInt(v))}
          >
            <SelectTrigger className="w-56 h-9">
              <SelectValue placeholder="全部章節" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部章節</SelectItem>
              {(chapters || []).map((ch: any) => (
                <SelectItem key={ch.id} value={String(ch.id)}>
                  第 {ch.chapterNumber} 章：{ch.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-xs text-gray-400 ml-auto">共 {qaList?.length || 0} 個項目</span>
        </div>

        {/* QA 列表 */}
        <div className="space-y-3">
          {!qaList?.length ? (
            <div className="bg-white rounded-xl border border-gray-200 py-16 text-center text-gray-400">
              <FileText className="w-10 h-10 mx-auto mb-3 opacity-40" />
              <p>尚未新增任何項目</p>
              <p className="text-xs mt-1">點擊「新增項目」開始備課</p>
            </div>
          ) : (
            qaList.map((qa: UnitQA) => {
              const typeInfo = QA_TYPE_LABELS[qa.qaType];
              const TypeIcon = typeInfo.icon;
              return (
                <div
                  key={qa.id}
                  className={`bg-white rounded-xl border p-4 ${qa.isActive ? "border-gray-200" : "border-gray-100 opacity-60"}`}
                >
                  <div className="flex items-start gap-3">
                    <GripVertical className="w-4 h-4 text-gray-300 mt-1 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-2 flex-wrap">
                        <Badge className={`text-xs ${typeInfo.color}`}>
                          <TypeIcon className="w-3 h-3 mr-1" />{typeInfo.label}
                        </Badge>
                        {qa.pageRef && (
                          <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
                            第 {qa.pageRef} 頁
                          </span>
                        )}
                        {qa.caseLabel && (
                          <span className="text-xs bg-purple-100 text-purple-600 px-2 py-0.5 rounded-full">
                            {qa.caseLabel}
                          </span>
                        )}
                        {!qa.isActive && (
                          <span className="text-xs bg-gray-100 text-gray-400 px-2 py-0.5 rounded-full">已隱藏</span>
                        )}
                      </div>
                      <p className="text-gray-800 text-sm leading-relaxed line-clamp-2">{qa.displayText}</p>
                      {qa.qaType === "question" && qa.questionText && (
                        <p className="text-blue-700 text-sm mt-1 font-medium">❓ {qa.questionText}</p>
                      )}
                      {qa.qaType === "question" && qa.options && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {(qa.options as Option[]).map((opt) => (
                            <span
                              key={opt.label}
                              className={`text-xs px-2 py-0.5 rounded border ${opt.label === qa.correctAnswer ? "bg-green-100 text-green-700 border-green-300 font-medium" : "bg-gray-50 text-gray-600 border-gray-200"}`}
                            >
                              {opt.label}. {opt.text.slice(0, 20)}{opt.text.length > 20 ? "..." : ""}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => openEdit(qa)}>
                        <Pencil className="w-3.5 h-3.5 text-gray-500" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0 text-red-400 hover:text-red-600"
                        onClick={() => {
                          if (confirm("確定刪除此項目？")) deleteMutation.mutate({ id: qa.id });
                        }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 編輯/新增 Dialog */}
      <Dialog open={showEditor} onOpenChange={setShowEditor}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingQA ? "編輯項目" : "新增項目"}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* 類型選擇 */}
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1.5 block">項目類型</label>
              <div className="flex gap-2">
                {(["case_study", "question", "notice"] as QAType[]).map((type) => {
                  const info = QA_TYPE_LABELS[type];
                  const Icon = info.icon;
                  return (
                    <button
                      key={type}
                      onClick={() => setForm(f => ({ ...f, qaType: type }))}
                      className={`flex-1 py-2 px-3 rounded-lg border text-sm font-medium transition-colors flex items-center justify-center gap-1.5 ${form.qaType === type ? info.color + " border-current" : "border-gray-200 text-gray-500 hover:border-gray-300"}`}
                    >
                      <Icon className="w-4 h-4" />{info.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 頁碼 + 案例標籤 */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                  參考頁碼 <span className="text-gray-400 font-normal">（選填）</span>
                </label>
                <Input
                  type="number"
                  placeholder="例如：35"
                  value={form.pageRef}
                  onChange={e => setForm(f => ({ ...f, pageRef: e.target.value }))}
                />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                  案例標籤 <span className="text-gray-400 font-normal">（選填）</span>
                </label>
                <Input
                  placeholder="例如：案例一"
                  value={form.caseLabel}
                  onChange={e => setForm(f => ({ ...f, caseLabel: e.target.value }))}
                />
              </div>
            </div>

            {/* 顯示文字 */}
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                顯示文字 <span className="text-red-500">*</span>
                <span className="text-gray-400 font-normal ml-1">（學生看到的內容，可省略部分以「⋯⋯（省略）⋯⋯」表示）</span>
              </label>
              <Textarea
                placeholder={form.qaType === "case_study"
                  ? "例如：請同學翻到第 35 頁，閱讀「案例一」。\n\n誠實信用原則，作為民法特別是債法中的最高指導原則⋯⋯（省略）⋯⋯對于指導民事審判實踐具有非常重要的作用。"
                  : form.qaType === "notice"
                  ? "例如：⚠️ 注意：以下概念是本章重點，請仔細閱讀。"
                  : "例如：請同學翻到第 35 頁，思考以下問題："}
                value={form.displayText}
                onChange={e => setForm(f => ({ ...f, displayText: e.target.value }))}
                rows={4}
              />
            </div>

            {/* 問答題專屬欄位 */}
            {form.qaType === "question" && (
              <>
                <div>
                  <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                    問題文字 <span className="text-red-500">*</span>
                  </label>
                  <Input
                    placeholder="例如：請問案例一中，XX 的行為屬於何種法律行為？"
                    value={form.questionText}
                    onChange={e => setForm(f => ({ ...f, questionText: e.target.value }))}
                  />
                </div>

                <div>
                  <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                    選項設計 <span className="text-red-500">*</span>
                    <span className="text-gray-400 font-normal ml-1">（綠色為正確答案）</span>
                  </label>
                  <div className="space-y-2">
                    {form.options.map((opt, idx) => (
                      <div key={opt.label} className="flex items-center gap-2">
                        <button
                          onClick={() => setForm(f => ({
                            ...f,
                            correctAnswer: opt.label,
                            options: f.options.map((o, i) => ({ ...o, isCorrect: i === idx })),
                          }))}
                          className={`w-8 h-8 rounded-full border-2 flex items-center justify-center text-sm font-bold flex-shrink-0 transition-colors ${opt.isCorrect ? "bg-green-500 border-green-500 text-white" : "border-gray-300 text-gray-500 hover:border-green-400"}`}
                        >
                          {opt.label}
                        </button>
                        <Input
                          placeholder={`選項 ${opt.label} 的內容`}
                          value={opt.text}
                          onChange={e => setForm(f => ({
                            ...f,
                            options: f.options.map((o, i) => i === idx ? { ...o, text: e.target.value } : o),
                          }))}
                          className={opt.isCorrect ? "border-green-300 bg-green-50" : ""}
                        />
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-gray-400 mt-1">點擊字母圓圈設定正確答案</p>
                </div>

                <div>
                  <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                    答案解析 <span className="text-gray-400 font-normal">（選填，學生答題後顯示）</span>
                  </label>
                  <Textarea
                    placeholder="解析說明，讓學生了解為什麼選這個答案"
                    value={form.explanation}
                    onChange={e => setForm(f => ({ ...f, explanation: e.target.value }))}
                    rows={3}
                  />
                </div>
              </>
            )}

            {/* 排序 */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1.5 block">排序數字（小的在前）</label>
                <Input
                  type="number"
                  value={form.sortOrder}
                  onChange={e => setForm(f => ({ ...f, sortOrder: parseInt(e.target.value) || 0 }))}
                />
              </div>
              <div className="flex items-end">
                <button
                  onClick={() => setForm(f => ({ ...f, isActive: !f.isActive }))}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg border text-sm transition-colors ${form.isActive ? "border-green-300 bg-green-50 text-green-700" : "border-gray-200 bg-gray-50 text-gray-500"}`}
                >
                  {form.isActive ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  {form.isActive ? "顯示中" : "已隱藏"}
                </button>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEditor(false)}>取消</Button>
            <Button onClick={handleSave} disabled={createMutation.isPending || updateMutation.isPending}>
              {editingQA ? "儲存修改" : "新增項目"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 書本設定 Dialog */}
      <Dialog open={showSettings} onOpenChange={setShowSettings}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              <Coins className="w-5 h-5 inline mr-2 text-yellow-500" />
              書本點數與挑戰設定
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="bg-blue-50 rounded-lg p-3 text-sm text-blue-700">
              點數僅限本書使用，不可跨書轉移
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1.5 block">購書驗證贈送點數</label>
                <Input
                  type="number"
                  min={0}
                  value={settingsForm.initialCredits}
                  onChange={e => setSettingsForm(f => ({ ...f, initialCredits: parseInt(e.target.value) || 0 }))}
                />
                <p className="text-xs text-gray-400 mt-1">驗證成功後一次性贈送</p>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1.5 block">每次驗證成功贈點</label>
                <Input
                  type="number"
                  min={0}
                  value={settingsForm.verifyBonusCredits}
                  onChange={e => setSettingsForm(f => ({ ...f, verifyBonusCredits: parseInt(e.target.value) || 0 }))}
                />
                <p className="text-xs text-gray-400 mt-1">章節切換驗證通過後贈送</p>
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1.5 block">每次提問扣點</label>
                <Input
                  type="number"
                  min={0}
                  value={settingsForm.questionCost}
                  onChange={e => setSettingsForm(f => ({ ...f, questionCost: parseInt(e.target.value) || 0 }))}
                />
                <p className="text-xs text-gray-400 mt-1">單元完成後開放提問</p>
              </div>
            </div>

            <hr />

            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-medium text-gray-700">挑戰考題</span>
                <button
                  onClick={() => setSettingsForm(f => ({ ...f, challengeEnabled: !f.challengeEnabled }))}
                  className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${settingsForm.challengeEnabled ? "bg-green-100 text-green-700 border-green-300" : "bg-gray-100 text-gray-500 border-gray-200"}`}
                >
                  {settingsForm.challengeEnabled ? "已開啟" : "已關閉"}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sm font-medium text-gray-700 mb-1.5 block">挑戰題數</label>
                  <Input
                    type="number"
                    min={1}
                    max={50}
                    value={settingsForm.challengeQuestionCount}
                    onChange={e => setSettingsForm(f => ({ ...f, challengeQuestionCount: parseInt(e.target.value) || 5 }))}
                  />
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-700 mb-1.5 block">全對獎勵點數</label>
                  <Input
                    type="number"
                    min={0}
                    value={settingsForm.challengeRewardCredits}
                    onChange={e => setSettingsForm(f => ({ ...f, challengeRewardCredits: parseInt(e.target.value) || 0 }))}
                  />
                </div>
              </div>
            </div>

            <hr />

            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-700">章節切換驗證</p>
                <p className="text-xs text-gray-400">每日第一次切換章節需驗證</p>
              </div>
              <button
                onClick={() => setSettingsForm(f => ({ ...f, chapterVerifyEnabled: !f.chapterVerifyEnabled }))}
                className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${settingsForm.chapterVerifyEnabled ? "bg-green-100 text-green-700 border-green-300" : "bg-gray-100 text-gray-500 border-gray-200"}`}
              >
                {settingsForm.chapterVerifyEnabled ? "已開啟" : "已關閉"}
              </button>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowSettings(false)}>取消</Button>
            <Button onClick={handleSaveSettings} disabled={updateSettingsMutation.isPending}>
              儲存設定
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* AI 自動備課對話框 */}
      <Dialog open={showAutoGenDialog} onOpenChange={setShowAutoGenDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-purple-600" />
              AI 自動備課
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-sm text-gray-600">
              AI 將自動分析書本內容，為
              {selectedChapterId
                ? `所選章節`
                : `所有章節`
              }
              生成：
            </p>
            <ul className="text-sm text-gray-700 space-y-1 pl-4 list-disc">
              <li>案例說明卡片（請翻到第X頁閱讀...）</li>
              <li>互動問答題（選項為原文亂序排列，必須翻書才能選對）</li>
              <li>單元學習完成提示</li>
            </ul>
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-700">
              ⚠️ 每個章節會呼叫一次 AI，章節越多耗時越長。請耐心等待。
            </div>
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="replaceExisting"
                checked={autoGenReplaceExisting}
                onChange={e => setAutoGenReplaceExisting(e.target.checked)}
                className="rounded"
              />
              <label htmlFor="replaceExisting" className="text-sm text-gray-600 cursor-pointer">
                清除現有備課內容，重新生成
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAutoGenDialog(false)} disabled={autoGenMutation.isPending}>
              取消
            </Button>
            <Button
              onClick={() => autoGenMutation.mutate({ bookId, chapterId: selectedChapterId, replaceExisting: autoGenReplaceExisting })}
              disabled={autoGenMutation.isPending}
              className="bg-purple-600 hover:bg-purple-700"
            >
              {autoGenMutation.isPending ? (
                <><Loader2 className="w-4 h-4 mr-1 animate-spin" />AI 生成中...</>
              ) : (
                <><Sparkles className="w-4 h-4 mr-1" />開始自動備課</>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
