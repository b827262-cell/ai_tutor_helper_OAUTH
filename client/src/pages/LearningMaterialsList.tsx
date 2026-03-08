/**
 * 學生學習資料列表頁面
 * 頂部分三區：免費試閱、精選付費、班內生專用
 * 付費資料：第一次點進去扣點，之後免費（已解鎖）
 */

import { useState, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { BookOpen, FileText, GraduationCap, FolderOpen, ArrowRight, Search, X, Coins, Lock, Unlock, Pencil, Star, Users, Gift } from "lucide-react";
import { useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { toast } from "sonner";

type Category = "lecture" | "exam" | "course" | "other";
type AccessSection = "all" | "free" | "paid" | "class";

export default function LearningMaterialsList() {
  const [, setLocation] = useLocation();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const [activeSection, setActiveSection] = useState<AccessSection>("all");
  const [selectedCategory, setSelectedCategory] = useState<Category | "all">("all");
  const [searchKeyword, setSearchKeyword] = useState("");

  // 解鎖確認對話框
  const [unlockDialog, setUnlockDialog] = useState<{ open: boolean; materialId: number; title: string; pointCost: number }>({
    open: false, materialId: 0, title: "", pointCost: 0,
  });

  // 管理員設定點數對話框
  const [editPointDialog, setEditPointDialog] = useState<{ open: boolean; materialId: number; title: string; current: number }>({
    open: false, materialId: 0, title: "", current: 0,
  });
  const [editPointValue, setEditPointValue] = useState("0");

  // 獲取學習資料列表
  const { data, isLoading, refetch } = trpc.learningMaterials.list.useQuery({
    category: selectedCategory === "all" ? undefined : selectedCategory,
  });

  // 獲取已解鎖的資料 ID 列表
  const { data: unlockedData, refetch: refetchUnlocked } = trpc.learningMaterials.getUnlockedMaterialIds.useQuery();
  const unlockedIds = new Set(unlockedData?.unlockedIds ?? []);

  // 解鎖 mutation
  const unlockMutation = trpc.learningMaterials.unlockMaterial.useMutation({
    onSuccess: (result) => {
      refetchUnlocked();
      if (result.pointsSpent > 0) {
        toast.success(`已扣除 ${result.pointsSpent} 點，資料已解鎖！`);
      }
      setLocation(`/learning/${unlockDialog.materialId}`);
      setUnlockDialog(prev => ({ ...prev, open: false }));
    },
    onError: (err) => {
      toast.error(err.message || "解鎖失敗，請稍後再試");
    },
  });

  // 更新點數 mutation（管理員）
  const updatePointCostMutation = trpc.learningMaterials.updatePointCost.useMutation({
    onSuccess: () => {
      toast.success("點數設定已更新");
      refetch();
      setEditPointDialog(prev => ({ ...prev, open: false }));
    },
    onError: () => toast.error("更新失敗"),
  });

  // 點擊資料卡片
  const handleMaterialClick = (material: { id: number; title: string; pointCost: number; accessMode?: string }) => {
    const cost = material.pointCost ?? 0;
    const accessMode = material.accessMode || 'public';
    // 班內生專用：跳轉到驗證頁面
    if (accessMode === 'class_only' && !isAdmin) {
      const verifiedMaterials: string[] = JSON.parse(sessionStorage.getItem('class_verified_materials') || '[]');
      if (verifiedMaterials.includes(String(material.id))) {
        setLocation(`/learning/${material.id}`);
      } else {
        setLocation(`/class-student-verify?materialId=${material.id}&returnUrl=/learning/${material.id}`);
      }
      return;
    }
    if (cost === 0 || unlockedIds.has(material.id) || isAdmin) {
      setLocation(`/learning/${material.id}`);
      return;
    }
    setUnlockDialog({ open: true, materialId: material.id, title: material.title, pointCost: cost });
  };

  // 所有資料
  const allMaterials = data?.materials ?? [];

  // 依分區統計數量（以 accessMode 為主）
  const classMaterials = allMaterials.filter(m => (m as any).accessMode === 'class_only');
  const nonClassMaterials = allMaterials.filter(m => (m as any).accessMode !== 'class_only');
  const freeMaterials = nonClassMaterials.filter(m => (m.pointCost ?? 0) === 0);
  const paidMaterials = nonClassMaterials.filter(m => (m.pointCost ?? 0) > 0);

  // 依分區 + 分類 + 關鍵字篩選
  const filteredMaterials = useMemo(() => {
    let materials = allMaterials;
    if (activeSection === "free") materials = freeMaterials;
    else if (activeSection === "paid") materials = paidMaterials;
    else if (activeSection === "class") materials = classMaterials;

    if (selectedCategory !== "all") {
      materials = materials.filter(m => m.category === selectedCategory);
    }
    if (searchKeyword.trim()) {
      const keyword = searchKeyword.trim().toLowerCase();
      materials = materials.filter(m =>
        m.title.toLowerCase().includes(keyword) ||
        (m.subjectName && m.subjectName.toLowerCase().includes(keyword))
      );
    }
    return materials;
  }, [allMaterials, activeSection, selectedCategory, searchKeyword]);

  const extractSubjectName = (title: string): string | null => {
    const angleMatch = title.match(/[《〈【\[「]([^》〉】\]」]{1,20})[》〉】\]」]/);
    if (angleMatch) return angleMatch[1];
    const dotParts = title.split(/[・·]/);
    if (dotParts.length > 1) {
      const last = dotParts[dotParts.length - 1].trim();
      if (last.length > 0 && last.length <= 20) return last;
    }
    return null;
  };

  const getCategoryIcon = (category: Category) => {
    switch (category) {
      case "lecture": return <BookOpen className="w-6 h-6" />;
      case "exam": return <FileText className="w-6 h-6" />;
      case "course": return <GraduationCap className="w-6 h-6" />;
      default: return <FolderOpen className="w-6 h-6" />;
    }
  };

  const getCategoryName = (category: Category) => {
    switch (category) {
      case "lecture": return "講義";
      case "exam": return "考題";
      case "course": return "課程";
      default: return "其他";
    }
  };

  const getCategoryColor = (category: Category) => {
    switch (category) {
      case "lecture": return "text-blue-600 bg-blue-50";
      case "exam": return "text-green-600 bg-green-50";
      case "course": return "text-purple-600 bg-purple-50";
      default: return "text-gray-600 bg-gray-50";
    }
  };

  const sections = [
    {
      key: "free" as AccessSection,
      label: "免費試閱",
      desc: "免費練習，無限次數",
      icon: <Gift className="w-8 h-8 text-green-500" />,
      count: freeMaterials.length,
      countLabel: `${freeMaterials.length} 份資料`,
      border: activeSection === "free" ? "border-green-500 bg-green-50" : "border-border hover:border-green-300",
      countColor: "text-green-600",
    },
    {
      key: "paid" as AccessSection,
      label: "精選付費",
      desc: "高品質資料庫，需要點數",
      icon: <Star className="w-8 h-8 text-amber-500" />,
      count: paidMaterials.length,
      countLabel: `${paidMaterials.length} 份資料`,
      border: activeSection === "paid" ? "border-amber-500 bg-amber-50" : "border-border hover:border-amber-300",
      countColor: "text-amber-600",
    },
    {
      key: "class" as AccessSection,
      label: "班內生專用",
      desc: "僅限班內學員使用",
      icon: <Users className="w-8 h-8 text-blue-500" />,
      count: classMaterials.length,
      countLabel: `${classMaterials.length} 份資料`,
      border: activeSection === "class" ? "border-blue-500 bg-blue-50" : "border-border hover:border-blue-300",
      countColor: "text-blue-600",
    },
  ];

  return (
    <div className="container mx-auto py-8">
      <div className="mb-6">
        <h1 className="text-3xl font-bold mb-2">學習資料</h1>
        <p className="text-muted-foreground">選擇學習資料，開始與 AI 學習助教互動學習</p>
      </div>

      {/* 分區卡片 */}
      <div className="grid grid-cols-3 gap-4 mb-8">
        {sections.map((sec) => (
          <div
            key={sec.key}
            className={`border-2 rounded-xl p-5 cursor-pointer transition-all ${sec.border}`}
            onClick={() => setActiveSection(activeSection === sec.key ? "all" : sec.key)}
          >
            <div className="flex items-center gap-3 mb-2">
              {sec.icon}
              <div>
                <div className="font-bold text-base">{sec.label}</div>
                <div className="text-sm text-muted-foreground">{sec.desc}</div>
              </div>
            </div>
            <div className={`text-sm font-medium ${sec.countColor}`}>{sec.countLabel}</div>
          </div>
        ))}
      </div>

      {/* 搜尋框 */}
      <div className="relative mb-4">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
        <Input
          className="pl-9 pr-9"
          placeholder="輸入關鍵字搜尋學習資料..."
          value={searchKeyword}
          onChange={(e) => setSearchKeyword(e.target.value)}
        />
        {searchKeyword && (
          <button
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            onClick={() => setSearchKeyword("")}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* 分類篩選 */}
      <div className="flex gap-2 mb-6 flex-wrap">
        {(["all", "lecture", "exam", "course", "other"] as const).map((cat) => (
          <Button
            key={cat}
            variant={selectedCategory === cat ? "default" : "outline"}
            size="sm"
            onClick={() => setSelectedCategory(cat)}
          >
            {cat === "all" ? "全部" : getCategoryName(cat as Category)}
          </Button>
        ))}
      </div>

      {/* 目前分區提示 */}
      {activeSection !== "all" && (
        <div className="flex items-center gap-2 mb-4">
          <span className="text-sm text-muted-foreground">
            目前顯示：<span className="font-medium text-foreground">
              {sections.find(s => s.key === activeSection)?.label}
            </span>
          </span>
          <Button variant="ghost" size="sm" className="text-xs h-6" onClick={() => setActiveSection("all")}>
            顯示全部
          </Button>
        </div>
      )}

      {/* 搜尋結果提示 */}
      {searchKeyword.trim() && (
        <p className="text-sm text-muted-foreground mb-4">
          搜尋「<span className="font-medium text-foreground">{searchKeyword}</span>」，共找到 {filteredMaterials.length} 筆結果
        </p>
      )}

      {/* 資料列表 */}
      {isLoading ? (
        <div className="text-center py-12">載入中...</div>
      ) : filteredMaterials.length === 0 ? (
        <div className="text-center py-12">
          <div className="text-muted-foreground mb-4">
            {searchKeyword.trim() ? `找不到包含「${searchKeyword}」的學習資料` : "此分區目前沒有可用的學習資料"}
          </div>
          {searchKeyword.trim() ? (
            <Button variant="outline" size="sm" onClick={() => setSearchKeyword("")}>清除搜尋</Button>
          ) : (
            <Button variant="outline" size="sm" onClick={() => setActiveSection("all")}>查看全部資料</Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredMaterials.map((material) => {
            const cost = material.pointCost ?? 0;
            const accessMode = (material as any).accessMode || 'public';
            const isClassOnly = accessMode === 'class_only';
            const isUnlocked = cost === 0 || unlockedIds.has(material.id) || isAdmin;
            const isPaid = cost > 0 && !isClassOnly;

            return (
              <Card
                key={material.id}
                className="hover:shadow-lg transition-shadow cursor-pointer relative"
                onClick={() => handleMaterialClick({ id: material.id, title: material.title, pointCost: cost, accessMode })}
              >
                {/* 存取模式標籤（右上角） */}
                <div className="absolute top-3 right-3 z-10 flex flex-col items-end gap-1">
                  {isClassOnly ? (
                    <span className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full bg-blue-100 text-blue-700 font-medium">
                      🏫 班內生專用
                    </span>
                  ) : isPaid ? (
                    <span className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full bg-amber-100 text-amber-700 font-medium">
                      <Coins className="w-3 h-3" />{cost} 點
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full bg-green-100 text-green-700 font-medium">
                      🎁 免費
                    </span>
                  )}
                  {/* 解鎖狀態 */}
                  {!isClassOnly && isUnlocked && isPaid && (
                    <span className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full bg-green-100 text-green-700 font-medium">
                      <Unlock className="w-3 h-3" />已解鎖
                    </span>
                  )}
                </div>

                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div className={`p-3 rounded-lg ${getCategoryColor(material.category as Category)}`}>
                      {(isPaid && !isUnlocked) || (isClassOnly) ? <Lock className="w-6 h-6" /> : getCategoryIcon(material.category as Category)}
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {isPaid || isClassOnly ? "" : `${material.pageCount || 0} 頁`}
                    </span>
                  </div>
                  <CardTitle className="mt-4 text-base leading-snug pr-16">{material.title}</CardTitle>
                  {(material.subjectName || extractSubjectName(material.title)) && (
                    <div className="mt-1">
                      <span className="text-lg font-bold text-primary">
                        {material.subjectName || extractSubjectName(material.title)}
                      </span>
                    </div>
                  )}
                  <CardDescription className="mt-1">
                    <span className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded ${getCategoryColor(material.category as Category)}`}>
                      {getCategoryName(material.category as Category)}
                    </span>
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">
                      {new Date(material.createdAt!).toLocaleDateString()}
                    </span>
                    <div className="flex items-center gap-1">
                      {/* 管理員：設定點數按鈕 */}
                      {isAdmin && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-xs text-gray-400 hover:text-blue-600"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditPointValue(String(cost));
                            setEditPointDialog({ open: true, materialId: material.id, title: material.title, current: cost });
                          }}
                        >
                          <Pencil className="w-3 h-3 mr-1" />
                          {cost === 0 ? "免費" : `${cost}點`}
                        </Button>
                      )}
                      <Button variant="ghost" size="sm">
                        {isClassOnly ? "進入課程" : isPaid && !isUnlocked ? "解鎖" : "開始學習"}
                        <ArrowRight className="w-4 h-4 ml-2" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* 解鎖確認對話框 */}
      <Dialog open={unlockDialog.open} onOpenChange={(open) => setUnlockDialog(prev => ({ ...prev, open }))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Coins className="w-5 h-5 text-amber-500" />
              解鎖學習資料
            </DialogTitle>
            <DialogDescription>
              <span className="font-medium text-foreground">「{unlockDialog.title}」</span>
              <br />
              此資料需要 <span className="font-bold text-amber-600">{unlockDialog.pointCost} 點</span> 才能解鎖。
              <br />
              解鎖後可無限次使用，包含所有 AI 功能，不再額外扣點。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUnlockDialog(prev => ({ ...prev, open: false }))}>
              取消
            </Button>
            <Button
              onClick={() => unlockMutation.mutate({ materialId: unlockDialog.materialId })}
              disabled={unlockMutation.isPending}
              className="bg-amber-500 hover:bg-amber-600"
            >
              {unlockMutation.isPending ? "解鎖中..." : `確認解鎖（扣 ${unlockDialog.pointCost} 點）`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 管理員設定點數對話框 */}
      <Dialog open={editPointDialog.open} onOpenChange={(open) => setEditPointDialog(prev => ({ ...prev, open }))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>設定解鎖點數</DialogTitle>
            <DialogDescription>
              「{editPointDialog.title}」
              <br />
              設定學員解鎖此資料需要的點數（0 = 免費試閱）
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Input
              type="number"
              min={0}
              max={9999}
              value={editPointValue}
              onChange={(e) => setEditPointValue(e.target.value)}
              placeholder="輸入點數（0=免費試閱）"
            />
            <p className="text-xs text-muted-foreground mt-2">
              提示：0 = 免費試閱，1~50 = 精選付費，51 以上 = 班內生專用
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditPointDialog(prev => ({ ...prev, open: false }))}>
              取消
            </Button>
            <Button
              onClick={() => updatePointCostMutation.mutate({ id: editPointDialog.materialId, pointCost: parseInt(editPointValue) || 0 })}
              disabled={updatePointCostMutation.isPending}
            >
              {updatePointCostMutation.isPending ? "儲存中..." : "儲存"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
