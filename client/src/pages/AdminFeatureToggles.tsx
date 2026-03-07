import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { BarChart3, BookOpen, FileEdit, Library, Scale, MessageCircle, GraduationCap, Settings2, Eye, EyeOff, Users, Lock, ShieldOff, ShieldCheck, Globe } from "lucide-react";

const FEATURE_LABELS: Record<string, { label: string; description: string; icon: React.ElementType; color: string }> = {
  student_portal: {
    label: "智能專區（整體）",
    description: "控制導覽列「智能專區」按鈕的顯示，關閉後學生看不到智能專區入口",
    icon: BarChart3,
    color: "text-blue-600",
  },
  practice_system: {
    label: "① 練題系統",
    description: "選擇科目和題目數量，開始練習考試，每個題目都會記錄你的學習對話",
    icon: BookOpen,
    color: "text-indigo-600",
  },
  learning_materials: {
    label: "② 學習資料",
    description: "瀏覽講義、考題、課程 PDF，與 AI 學習助教互動學習",
    icon: Library,
    color: "text-green-600",
  },
  essay_grading: {
    label: "③ 申論批改",
    description: "隨機抽取申論題進行練習，AI 會根據標準答案進行多維度評分",
    icon: FileEdit,
    color: "text-orange-600",
  },
  smart_classroom: {
    label: "④ 智能課堂",
    description: "全方位學習平台，支援多種學科知識庫，AI 引導式教學",
    icon: GraduationCap,
    color: "text-purple-600",
  },
  law_book: {
    label: "⑤ 六法全書",
    description: "快速查詢法條內容，收藏重要法條、記錄學習筆記",
    icon: Scale,
    color: "text-red-600",
  },
  material_qa: {
    label: "⑥ 教材Q&A",
    description: "選擇老師和教材，透過對話式學習，AI 會根據該老師的講義回答問題",
    icon: MessageCircle,
    color: "text-teal-600",
  },
};

export default function AdminFeatureToggles() {
  const { data, isLoading, refetch } = trpc.featureToggles.getAllAdmin.useQuery();
  const [pendingToggles, setPendingToggles] = useState<Record<string, boolean>>({});

  // 全站學生存取開關
  const { data: studentAccessData, isLoading: studentAccessLoading, refetch: refetchStudentAccess } = trpc.featureToggles.getStudentAccess.useQuery();
  const [studentAccessPending, setStudentAccessPending] = useState(false);
  const setStudentAccessMutation = trpc.featureToggles.setStudentAccess.useMutation({
    onSuccess: (_, variables) => {
      toast.success(variables.enabled ? "✅ 已開放學生存取系統" : "🔒 已關閉學生存取系統");
      refetchStudentAccess();
      setStudentAccessPending(false);
    },
    onError: (error) => {
      toast.error(`更新失敗：${error.message}`);
      setStudentAccessPending(false);
    },
  });
  const studentAccessEnabled = studentAccessPending
    ? setStudentAccessMutation.variables?.enabled ?? (studentAccessData?.enabled ?? true)
    : (studentAccessData?.enabled ?? true);
  const handleStudentAccessToggle = (enabled: boolean) => {
    setStudentAccessPending(true);
    setStudentAccessMutation.mutate({ enabled });
  };

  const updateMutation = trpc.featureToggles.update.useMutation({
    onSuccess: (_, variables) => {
      const scopeLabel = variables.scope === "internal" ? "（內部）" : "（外部）";
      toast.success(`已${variables.enabled ? "開啟" : "關閉"} ${FEATURE_LABELS[variables.key]?.label} ${scopeLabel}`);
      refetch();
      const pendingKey = `${variables.scope}_${variables.key}`;
      setPendingToggles(prev => {
        const next = { ...prev };
        delete next[pendingKey];
        return next;
      });
    },
    onError: (error, variables) => {
      toast.error(`更新失敗：${error.message}`);
      const pendingKey = `${variables.scope}_${variables.key}`;
      setPendingToggles(prev => {
        const next = { ...prev };
        delete next[pendingKey];
        return next;
      });
      refetch();
    },
  });

  const handleToggle = (key: string, enabled: boolean, scope: "external" | "internal") => {
    const pendingKey = `${scope}_${key}`;
    setPendingToggles(prev => ({ ...prev, [pendingKey]: enabled }));
    updateMutation.mutate({ key: key as any, enabled, scope });
  };

  const getExternalValue = (key: string): boolean => {
    const pendingKey = `external_${key}`;
    if (pendingKey in pendingToggles) return pendingToggles[pendingKey];
    return data?.external?.[key] ?? true;
  };

  const getInternalValue = (key: string): boolean => {
    const pendingKey = `internal_${key}`;
    if (pendingKey in pendingToggles) return pendingToggles[pendingKey];
    return data?.internal?.[key] ?? true;
  };

  if (isLoading) {
    return (
      <div className="p-8 flex items-center justify-center">
        <div className="text-muted-foreground">載入中...</div>
      </div>
    );
  }

  const subFeatures = ["practice_system", "learning_materials", "essay_grading", "smart_classroom", "law_book", "material_qa"];

  // 智能課堂：排除學習資料向量化科目的開關
  const { data: excludeData, isLoading: excludeLoading, refetch: refetchExclude } = trpc.featureToggles.getSmartClassroomExcludeLearningMaterial.useQuery();
  const [excludePending, setExcludePending] = useState(false);
  const setExcludeMutation = trpc.featureToggles.setSmartClassroomExcludeLearningMaterial.useMutation({
    onSuccess: (_, variables) => {
      toast.success(variables.enabled ? '智能課堂已隱藏學習資料科目' : '智能課堂已顯示學習資料科目');
      refetchExclude();
      setExcludePending(false);
    },
    onError: (error) => {
      toast.error(`更新失敗：${error.message}`);
      setExcludePending(false);
    },
  });
  const excludeEnabled = excludePending
    ? setExcludeMutation.variables?.enabled ?? (excludeData?.enabled ?? false)
    : (excludeData?.enabled ?? false);
  const handleExcludeToggle = (enabled: boolean) => {
    setExcludePending(true);
    setExcludeMutation.mutate({ enabled });
  };

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Settings2 className="w-6 h-6 text-primary" />
        <div>
          <h1 className="text-2xl font-bold">功能開關設定</h1>
          <p className="text-muted-foreground text-sm">每個功能有兩層開關：外部控制學生是否看到，內部控制管理員是否可測試</p>
        </div>
      </div>

      {/* 全站學生存取開關 - 最顯眼的大開關 */}
      <Card className={`border-2 ${studentAccessEnabled ? "border-green-300 bg-green-50/30" : "border-red-300 bg-red-50/30"}`}>
        <CardContent className="pt-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className={`p-3 rounded-xl ${studentAccessEnabled ? "bg-green-100" : "bg-red-100"}`}>
                {studentAccessEnabled ? (
                  <ShieldCheck className="w-7 h-7 text-green-600" />
                ) : (
                  <ShieldOff className="w-7 h-7 text-red-600" />
                )}
              </div>
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <h2 className="text-lg font-bold">全站學生存取</h2>
                  <Badge className={studentAccessEnabled ? "bg-green-100 text-green-700 border-green-300" : "bg-red-100 text-red-700 border-red-300"} variant="outline">
                    {studentAccessEnabled ? "✅ 已開放" : "🔒 已關閉"}
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  {studentAccessEnabled
                    ? "學生可以正常使用系統。關閉後，所有非管理員用戶將看到「系統尚未開放」頁面。"
                    : "系統已關閉。學生進入任何頁面都會看到「系統尚未開放」提示，管理員不受影響。"}
                </p>
              </div>
            </div>
            <Switch
              checked={studentAccessEnabled}
              onCheckedChange={handleStudentAccessToggle}
              disabled={studentAccessLoading || studentAccessPending}
              className="scale-125"
            />
          </div>
        </CardContent>
      </Card>

      {/* 說明卡 */}
      <div className="grid grid-cols-2 gap-3">
        <div className="flex items-start gap-2 p-3 rounded-lg bg-blue-50 border border-blue-200">
          <Users className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
          <div>
            <p className="text-xs font-semibold text-blue-700">外部開關</p>
            <p className="text-xs text-blue-600 mt-0.5">控制一般學生是否看到此功能</p>
          </div>
        </div>
        <div className="flex items-start gap-2 p-3 rounded-lg bg-purple-50 border border-purple-200">
          <Lock className="w-4 h-4 text-purple-600 mt-0.5 shrink-0" />
          <div>
            <p className="text-xs font-semibold text-purple-700">內部開關</p>
            <p className="text-xs text-purple-600 mt-0.5">外部關閉時，管理員仍可開啟測試</p>
          </div>
        </div>
      </div>

      {/* 智能專區整體開關 */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-3 mb-3">
            <div className="p-2 rounded-lg bg-blue-100">
              <BarChart3 className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <CardTitle className="text-base">智能專區（整體開關）</CardTitle>
              <CardDescription className="text-xs mt-0.5">
                控制導覽列「智能專區」按鈕的顯示。外部關閉後，學生看不到智能專區入口，以下六大功能也會一併隱藏。
              </CardDescription>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {/* 外部開關 */}
            <div className={`flex items-center justify-between p-3 rounded-lg border ${getExternalValue("student_portal") ? "border-blue-200 bg-blue-50/50" : "border-orange-200 bg-orange-50/30"}`}>
              <div className="flex items-center gap-2">
                <Users className="w-3.5 h-3.5 text-blue-500" />
                <span className="text-xs font-medium">外部（學生）</span>
                {getExternalValue("student_portal") ? (
                  <Badge variant="outline" className="text-green-600 border-green-300 bg-green-50 text-xs py-0">
                    <Eye className="w-3 h-3 mr-1" />開啟
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-orange-600 border-orange-300 bg-orange-50 text-xs py-0">
                    <EyeOff className="w-3 h-3 mr-1" />關閉
                  </Badge>
                )}
              </div>
              <Switch
                checked={getExternalValue("student_portal")}
                onCheckedChange={(v) => handleToggle("student_portal", v, "external")}
                disabled={"external_student_portal" in pendingToggles}
              />
            </div>
            {/* 內部開關 */}
            <div className={`flex items-center justify-between p-3 rounded-lg border ${getInternalValue("student_portal") ? "border-purple-200 bg-purple-50/50" : "border-gray-200 bg-gray-50/30"}`}>
              <div className="flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-purple-500" />
                <span className="text-xs font-medium">內部（管理員）</span>
                {getInternalValue("student_portal") ? (
                  <Badge variant="outline" className="text-purple-600 border-purple-300 bg-purple-50 text-xs py-0">
                    可測試
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-gray-500 border-gray-300 bg-gray-50 text-xs py-0">
                    關閉
                  </Badge>
                )}
              </div>
              <Switch
                checked={getInternalValue("student_portal")}
                onCheckedChange={(v) => handleToggle("student_portal", v, "internal")}
                disabled={"internal_student_portal" in pendingToggles}
              />
            </div>
          </div>
        </CardHeader>
      </Card>

      {/* 六大功能區開關 */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base text-muted-foreground font-medium">智能專區內六大功能</CardTitle>
          <CardDescription className="text-xs">
            各功能可單獨控制。外部關閉 = 學生看不到；內部開啟 = 管理員仍可進入測試。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-1 pt-0">
          {subFeatures.map((key, index) => {
            const meta = FEATURE_LABELS[key];
            const Icon = meta.icon;
            const extEnabled = getExternalValue(key);
            const intEnabled = getInternalValue(key);

            return (
              <div key={key}>
                {index > 0 && <Separator className="my-1" />}
                <div className="py-3 px-2 rounded-lg">
                  {/* 功能標題 */}
                  <div className="flex items-center gap-3 mb-2">
                    <div className="p-1.5 rounded-md bg-muted">
                      <Icon className={`w-4 h-4 ${extEnabled ? meta.color : "text-muted-foreground"}`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`text-sm font-medium ${!extEnabled ? "text-muted-foreground" : ""}`}>
                          {meta.label}
                        </span>
                        {!extEnabled && (
                          <Badge variant="outline" className="text-orange-600 border-orange-300 bg-orange-50 text-xs py-0">
                            外部已關閉
                          </Badge>
                        )}
                        {!extEnabled && intEnabled && (
                          <Badge variant="outline" className="text-purple-600 border-purple-300 bg-purple-50 text-xs py-0">
                            內部測試中
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground truncate">{meta.description}</p>
                    </div>
                  </div>
                  {/* 雙層開關 */}
                  <div className="grid grid-cols-2 gap-2 ml-9">
                    <div className={`flex items-center justify-between px-3 py-2 rounded-md border text-xs ${extEnabled ? "border-blue-200 bg-blue-50/40" : "border-orange-200 bg-orange-50/30"}`}>
                      <div className="flex items-center gap-1.5">
                        <Users className="w-3 h-3 text-blue-500" />
                        <span className="text-muted-foreground">外部</span>
                      </div>
                      <Switch
                        checked={extEnabled}
                        onCheckedChange={(v) => handleToggle(key, v, "external")}
                        disabled={`external_${key}` in pendingToggles}
                        className="scale-75"
                      />
                    </div>
                    <div className={`flex items-center justify-between px-3 py-2 rounded-md border text-xs ${intEnabled ? "border-purple-200 bg-purple-50/40" : "border-gray-200 bg-gray-50/30"}`}>
                      <div className="flex items-center gap-1.5">
                        <Lock className="w-3 h-3 text-purple-500" />
                        <span className="text-muted-foreground">內部</span>
                      </div>
                      <Switch
                        checked={intEnabled}
                        onCheckedChange={(v) => handleToggle(key, v, "internal")}
                        disabled={`internal_${key}` in pendingToggles}
                        className="scale-75"
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* 智能課堂進階設定 */}
      <Card className="border-amber-200">
        <CardHeader className="pb-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-amber-100">
              <GraduationCap className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <CardTitle className="text-base">智能課堂進階設定</CardTitle>
              <CardDescription className="text-xs mt-0.5">
                控制智能課堂的科目來源筛選
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          <div className={`flex items-center justify-between p-4 rounded-lg border ${excludeEnabled ? "border-amber-300 bg-amber-50/50" : "border-gray-200 bg-gray-50/30"}`}>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-sm font-medium">隱藏學習資料向量化的科目</span>
                {excludeEnabled ? (
                  <Badge variant="outline" className="text-amber-600 border-amber-300 bg-amber-50 text-xs py-0">
                    已隱藏
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-green-600 border-green-300 bg-green-50 text-xs py-0">
                    顯示中
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {excludeEnabled
                  ? '智能課堂的選科目頁面不顯示學習資料向量化的科目（如「心理學」、「資訊管理」），只顯示直接上傳知識庫的科目。'
                  : '智能課堂顯示所有科目，包含學習資料向量化的科目。開啟此開關可暫時隱藏這些科目。'}
              </p>
            </div>
            <Switch
              checked={excludeEnabled}
              onCheckedChange={handleExcludeToggle}
              disabled={excludeLoading || excludePending}
              className="ml-4"
            />
          </div>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground text-center">
        設定即時生效，學生重新整理頁面後即可看到變更
      </p>
    </div>
  );
}
