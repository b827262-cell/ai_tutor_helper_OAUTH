/**
 * 學習資料編輯頁面（管理者專用）
 * 獨立全頁面：左側基本資訊，右側完整題目列表
 */
import { useState, useEffect } from "react";
import { useParams, useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { ArrowLeft, Eye, Sparkles, Save } from "lucide-react";

type Category = string;

type EditableQuestion = {
  index: number;
  type: "choice" | "short_answer" | "drawing";
  questionText: string;
  options: string[] | null;
  correctAnswer: string | null;
  teacherSolution: string | null;
  hasImage: boolean;
};

export default function LearningMaterialEdit() {
  const params = useParams<{ id: string }>();
  const materialId = parseInt(params.id || "0");
  const [, navigate] = useLocation();

  const [form, setForm] = useState({
    title: "",
    category: "其他" as Category,
    subjectName: "",
    fileUrl: "",
    pointCost: 0,
    accessMode: "public" as "public" | "class_only" | "private",
  });

  const [editingQuestions, setEditingQuestions] = useState<EditableQuestion[]>([]);
  const [isSavingQuestions, setIsSavingQuestions] = useState(false);

  // 取得資料
  const { data, isLoading } = trpc.learningMaterials.getById.useQuery(
    { id: materialId },
    { enabled: materialId > 0 }
  );

  useEffect(() => {
    if (data?.material) {
      const m = data.material as any;
      setForm({
        title: m.title || "",
        category: m.category || "其他",
        subjectName: m.subjectName || "",
        fileUrl: m.fileUrl || "",
        pointCost: m.pointCost ?? 0,
        accessMode: (m.accessMode || "public") as "public" | "class_only" | "private",
      });
      const qs = data.extractedQuestions;
      if (Array.isArray(qs)) {
        setEditingQuestions(
          qs.map((q: any) => ({
            index: q.index,
            type: q.type || "choice",
            questionText: q.questionText || "",
            options: q.options || null,
            correctAnswer: q.correctAnswer || null,
            teacherSolution: q.teacherSolution || null,
            hasImage: Boolean(q.hasImage),
          }))
        );
      }
    }
  }, [data]);

  // 更新基本資訊
  const updateMutation = trpc.learningMaterials.update.useMutation({
    onSuccess: () => toast.success("基本資訊已儲存"),
    onError: (e) => toast.error(`儲存失敗：${e.message}`),
  });

  // 更新題目
  const updateQuestionsMutation = trpc.learningMaterials.updateExtractedQuestions.useMutation({
    onSuccess: (d) => {
      toast.success(`題目已儲存！共 ${d.questionCount} 題`);
      setIsSavingQuestions(false);
    },
    onError: (e) => {
      toast.error(`儲存失敗：${e.message}`);
      setIsSavingQuestions(false);
    },
  });

  // AI 建議科目
  const suggestMutation = trpc.learningMaterials.suggestTitle.useMutation({
    onSuccess: (d) => {
      if (d.suggested) {
        setForm((prev) => ({ ...prev, subjectName: d.suggested }));
        toast.success("已帶入 AI 建議科目");
      }
    },
  });

  const handleSaveInfo = () => {
    updateMutation.mutate({
      id: materialId,
      title: form.title,
      category: form.category,
      subjectName: form.subjectName,
      pointCost: form.pointCost,
      accessMode: form.accessMode,
    });
  };

  const handleSaveQuestions = () => {
    setIsSavingQuestions(true);
    updateQuestionsMutation.mutate({
      id: materialId,
      questions: editingQuestions,
    });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-muted-foreground">載入中...</div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen bg-background overflow-hidden">
      {/* 頂部導覽列 */}
      <div className="flex items-center gap-3 px-4 py-3 border-b bg-background flex-shrink-0">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate("/admin/learning-materials")}
          className="gap-1"
        >
          <ArrowLeft className="h-4 w-4" />
          返回列表
        </Button>
        <div className="h-4 w-px bg-border" />
        <span className="font-semibold text-sm truncate max-w-md">{form.title || "編輯學習資料"}</span>
        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleSaveInfo}
            disabled={updateMutation.isPending}
            className="gap-1"
          >
            <Save className="h-3.5 w-3.5" />
            {updateMutation.isPending ? "儲存中..." : "儲存基本資訊"}
          </Button>
          {editingQuestions.length > 0 && (
            <Button
              size="sm"
              onClick={handleSaveQuestions}
              disabled={isSavingQuestions}
              className="gap-1"
            >
              <Save className="h-3.5 w-3.5" />
              {isSavingQuestions ? "儲存中..." : `儲存題目（${editingQuestions.length} 題）`}
            </Button>
          )}
        </div>
      </div>

      {/* 主體：左右分欄 */}
      <div className="flex flex-1 overflow-hidden">
        {/* 左側：基本資訊（固定寬度） */}
        <div className="w-72 flex-shrink-0 border-r overflow-y-auto p-5 space-y-4 bg-muted/20">
          <h2 className="font-semibold text-sm text-muted-foreground uppercase tracking-wide">基本資訊</h2>

          {form.fileUrl && (
            <div>
              <label className="text-sm font-medium">PDF 預覽</label>
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.open(form.fileUrl, "_blank")}
                className="h-8 text-xs gap-1 mt-1 w-full"
              >
                <Eye className="h-3 w-3" />
                開新分頁預覽
              </Button>
            </div>
          )}

          <div>
            <label className="text-sm font-medium">標題 *</label>
            <Input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="請輸入資料標題"
              className="mt-1"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-sm font-medium">科目名稱</label>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => suggestMutation.mutate({ materialId })}
                disabled={suggestMutation.isPending}
                className="h-6 text-xs gap-1 px-2"
              >
                <Sparkles className="h-3 w-3" />
                {suggestMutation.isPending ? "分析中..." : "AI 建議"}
              </Button>
            </div>
            <Input
              value={form.subjectName}
              onChange={(e) => setForm({ ...form, subjectName: e.target.value })}
              placeholder="例如：中級會計學"
              className="mt-1"
            />
            <p className="text-xs text-muted-foreground mt-1">顯示在學生端卡片上</p>
          </div>

          <div>
            <label className="text-sm font-medium">分類 *</label>
            <Select
              value={form.category}
              onValueChange={(v: Category) => setForm({ ...form, category: v })}
            >
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="lecture">講義</SelectItem>
                <SelectItem value="exam">考題</SelectItem>
                <SelectItem value="course">課程</SelectItem>
                <SelectItem value="other">其他</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="text-sm font-medium">付費點數</label>
            <div className="flex items-center gap-2 mt-1">
              <Input
                type="number"
                min={0}
                max={9999}
                value={form.pointCost}
                onChange={(e) => setForm({ ...form, pointCost: parseInt(e.target.value) || 0 })}
                className="w-24"
              />
              <span className="text-xs text-muted-foreground">點（0=免費）</span>
            </div>
          </div>

          <div>
            <label className="text-sm font-medium">開放狀態</label>
            <div className="flex flex-col gap-1.5 mt-1">
              {[
                { value: "public", label: "🌍 公開" },
                { value: "class_only", label: "🏫 限班內生" },
                { value: "private", label: "🔒 不公開" },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setForm({ ...form, accessMode: opt.value as any })}
                  className={`px-3 py-1.5 rounded-md text-sm border transition-colors ${
                    form.accessMode === opt.value
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background border-border hover:bg-muted"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 右側：題目列表（佔滿剩餘空間） */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-6 py-3 border-b bg-muted/10 flex-shrink-0">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm">📝 已拆解題目</span>
              <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
                {editingQuestions.length > 0 ? `共 ${editingQuestions.length} 題` : "尚未提取"}
              </span>
            </div>
            {editingQuestions.length > 0 && (
              <Button
                size="sm"
                onClick={handleSaveQuestions}
                disabled={isSavingQuestions}
                className="h-8 text-xs gap-1"
              >
                <Save className="h-3 w-3" />
                {isSavingQuestions ? "儲存中..." : "儲存題目修改"}
              </Button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-6">
            {editingQuestions.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-muted-foreground gap-3">
                <div className="text-5xl">📚</div>
                <p className="text-sm">尚未提取題目，請回列表頁點擊「🔄 補提取題目」</p>
              </div>
            ) : (
              <div className="space-y-6 max-w-4xl mx-auto">
                {editingQuestions.map((q, qi) => (
                  <div key={qi} className="border rounded-xl p-5 bg-background shadow-sm space-y-4">
                    {/* 題目標頭 */}
                    <div className="flex items-center gap-2">
                      <span className="flex-shrink-0 w-9 h-9 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-sm font-bold">
                        {q.index}
                      </span>
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                          q.type === "choice"
                            ? "bg-green-100 text-green-700"
                            : q.type === "drawing"
                            ? "bg-purple-100 text-purple-700"
                            : "bg-orange-100 text-orange-700"
                        }`}
                      >
                        {q.type === "choice" ? "選擇題" : q.type === "drawing" ? "畫圖題" : "簡答題"}
                      </span>
                      {q.hasImage && (
                        <span className="text-xs bg-yellow-100 text-yellow-700 px-2 py-0.5 rounded-full">
                          🖼️ 含圖片
                        </span>
                      )}
                    </div>

                    {/* 題目內容 */}
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                        題目內容
                      </label>
                      <textarea
                        value={q.questionText}
                        onChange={(e) => {
                          const updated = [...editingQuestions];
                          updated[qi] = { ...updated[qi], questionText: e.target.value };
                          setEditingQuestions(updated);
                        }}
                        className="w-full mt-1.5 text-sm border rounded-lg p-3 min-h-[90px] resize-y bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                        placeholder="題目內容..."
                      />
                    </div>

                    {/* 選項（選擇題） */}
                    {q.type === "choice" && q.options && (
                      <div>
                        <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                          選項
                        </label>
                        <div className="mt-1.5 space-y-2">
                          {q.options.map((opt, oi) => (
                            <div key={oi} className="flex items-start gap-2">
                              <span
                                className={`flex-shrink-0 w-7 h-7 rounded-md flex items-center justify-center text-xs font-bold mt-0.5 ${
                                  q.correctAnswer === String.fromCharCode(65 + oi)
                                    ? "bg-green-500 text-white"
                                    : "bg-muted text-muted-foreground"
                                }`}
                              >
                                {String.fromCharCode(65 + oi)}
                              </span>
                              <textarea
                                value={opt}
                                onChange={(e) => {
                                  const updated = [...editingQuestions];
                                  const newOptions = [...(updated[qi].options || [])];
                                  newOptions[oi] = e.target.value;
                                  updated[qi] = { ...updated[qi], options: newOptions };
                                  setEditingQuestions(updated);
                                }}
                                className="flex-1 text-sm border rounded-lg p-2 min-h-[40px] resize-y bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                                rows={1}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 正確答案 */}
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                        正確答案
                      </label>
                      <div className="mt-1.5">
                        {q.type === "choice" ? (
                          <div className="flex gap-2 flex-wrap">
                            {["A", "B", "C", "D", "E"]
                              .slice(0, q.options?.length || 4)
                              .map((letter) => (
                                <button
                                  key={letter}
                                  type="button"
                                  onClick={() => {
                                    const updated = [...editingQuestions];
                                    updated[qi] = { ...updated[qi], correctAnswer: letter };
                                    setEditingQuestions(updated);
                                  }}
                                  className={`w-10 h-10 rounded-lg font-bold text-sm border-2 transition-colors ${
                                    q.correctAnswer === letter
                                      ? "bg-green-500 text-white border-green-500"
                                      : "bg-background border-border hover:bg-green-50 hover:border-green-300"
                                  }`}
                                >
                                  {letter}
                                </button>
                              ))}
                            {q.correctAnswer && (
                              <span className="flex items-center text-sm text-green-600 font-medium ml-2">
                                ✓ 答案：{q.correctAnswer}
                              </span>
                            )}
                          </div>
                        ) : (
                          <Input
                            value={q.correctAnswer || ""}
                            onChange={(e) => {
                              const updated = [...editingQuestions];
                              updated[qi] = { ...updated[qi], correctAnswer: e.target.value };
                              setEditingQuestions(updated);
                            }}
                            placeholder="輸入答案..."
                            className="text-sm"
                          />
                        )}
                      </div>
                    </div>

                    {/* 老師解答 */}
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                        老師解答 / 解析
                      </label>
                      <textarea
                        value={q.teacherSolution || ""}
                        onChange={(e) => {
                          const updated = [...editingQuestions];
                          updated[qi] = { ...updated[qi], teacherSolution: e.target.value };
                          setEditingQuestions(updated);
                        }}
                        className="w-full mt-1.5 text-sm border rounded-lg p-3 min-h-[70px] resize-y bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                        placeholder="老師解答或詳細解析..."
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
