import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { BarChart3, BookOpen, FileEdit, Library, Scale, MessageCircle, GraduationCap, Settings2, Eye, EyeOff } from "lucide-react";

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
  const { data, isLoading, refetch } = trpc.featureToggles.getAll.useQuery();
  const [pendingToggles, setPendingToggles] = useState<Record<string, boolean>>({});

  const updateMutation = trpc.featureToggles.update.useMutation({
    onSuccess: (_, variables) => {
      toast.success(`已${variables.enabled ? "開啟" : "關閉"} ${FEATURE_LABELS[variables.key]?.label}`);
      refetch();
      setPendingToggles(prev => {
        const next = { ...prev };
        delete next[variables.key];
        return next;
      });
    },
    onError: (error, variables) => {
      toast.error(`更新失敗：${error.message}`);
      setPendingToggles(prev => {
        const next = { ...prev };
        delete next[variables.key];
        return next;
      });
      refetch();
    },
  });

  const handleToggle = (key: string, enabled: boolean) => {
    setPendingToggles(prev => ({ ...prev, [key]: enabled }));
    updateMutation.mutate({ key: key as any, enabled });
  };

  const getToggleValue = (key: string): boolean => {
    if (key in pendingToggles) return pendingToggles[key];
    return data?.toggles?.[key] ?? true;
  };

  if (isLoading) {
    return (
      <div className="p-8 flex items-center justify-center">
        <div className="text-muted-foreground">載入中...</div>
      </div>
    );
  }

  const studentPortalEnabled = getToggleValue("student_portal");
  const subFeatures = ["practice_system", "learning_materials", "essay_grading", "smart_classroom", "law_book", "material_qa"];

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Settings2 className="w-6 h-6 text-primary" />
        <div>
          <h1 className="text-2xl font-bold">功能開關設定</h1>
          <p className="text-muted-foreground text-sm">控制學生端各功能的顯示與隱藏，關閉後學生將看不到對應功能入口</p>
        </div>
      </div>

      {/* 智能專區整體開關 */}
      <Card className={!studentPortalEnabled ? "border-orange-200 bg-orange-50/30" : ""}>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-lg bg-blue-100`}>
                <BarChart3 className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  智能專區（整體開關）
                  {studentPortalEnabled ? (
                    <Badge variant="outline" className="text-green-600 border-green-300 bg-green-50 text-xs">
                      <Eye className="w-3 h-3 mr-1" />顯示中
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-orange-600 border-orange-300 bg-orange-50 text-xs">
                      <EyeOff className="w-3 h-3 mr-1" />已隱藏
                    </Badge>
                  )}
                </CardTitle>
                <CardDescription className="text-xs mt-0.5">
                  控制導覽列「智能專區」按鈕的顯示。關閉後，學生看不到智能專區入口，以下六大功能也會一併隱藏。
                </CardDescription>
              </div>
            </div>
            <Switch
              checked={getToggleValue("student_portal")}
              onCheckedChange={(v) => handleToggle("student_portal", v)}
              disabled={"student_portal" in pendingToggles}
            />
          </div>
        </CardHeader>
      </Card>

      {/* 六大功能區開關 */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base text-muted-foreground font-medium">智能專區內六大功能</CardTitle>
          <CardDescription className="text-xs">
            各功能可單獨控制顯示/隱藏。若「智能專區」整體已關閉，以下設定不影響結果（學生仍看不到）。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-1 pt-0">
          {subFeatures.map((key, index) => {
            const meta = FEATURE_LABELS[key];
            const Icon = meta.icon;
            const enabled = getToggleValue(key);
            const isPending = key in pendingToggles;

            return (
              <div key={key}>
                {index > 0 && <Separator className="my-1" />}
                <div className={`flex items-center justify-between py-3 px-2 rounded-lg transition-colors ${!enabled ? "bg-muted/40" : "hover:bg-muted/20"}`}>
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className={`p-1.5 rounded-md bg-muted`}>
                      <Icon className={`w-4 h-4 ${enabled ? meta.color : "text-muted-foreground"}`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`text-sm font-medium ${!enabled ? "text-muted-foreground" : ""}`}>
                          {meta.label}
                        </span>
                        {!enabled && (
                          <Badge variant="outline" className="text-orange-600 border-orange-300 bg-orange-50 text-xs py-0">
                            已隱藏
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground truncate">{meta.description}</p>
                    </div>
                  </div>
                  <Switch
                    checked={enabled}
                    onCheckedChange={(v) => handleToggle(key, v)}
                    disabled={isPending}
                    className="ml-4 shrink-0"
                  />
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground text-center">
        設定即時生效，學生重新整理頁面後即可看到變更
      </p>
    </div>
  );
}
