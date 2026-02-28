/**
 * 學生學習資料列表頁面
 * 學生可以查看公開的學習資料，按分類篩選，點擊進入學習頁面
 */

import { useState, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BookOpen, FileText, GraduationCap, FolderOpen, ArrowRight, Search, X } from "lucide-react";
import { useLocation } from "wouter";

type Category = "lecture" | "exam" | "course" | "other";

export default function LearningMaterialsList() {
  const [, setLocation] = useLocation();
  const [selectedCategory, setSelectedCategory] = useState<Category | "all">("all");
  const [searchKeyword, setSearchKeyword] = useState("");

  // 獲取學習資料列表（不帶 category 篩選，改由前端篩選）
  const { data, isLoading } = trpc.learningMaterials.list.useQuery({
    category: selectedCategory === "all" ? undefined : selectedCategory,
  });

  // 前端關鍵字篩選
  const filteredMaterials = useMemo(() => {
    const materials = data?.materials ?? [];
    if (!searchKeyword.trim()) return materials;
    const keyword = searchKeyword.trim().toLowerCase();
    return materials.filter((m) =>
      m.title.toLowerCase().includes(keyword) ||
      (m.description && m.description.toLowerCase().includes(keyword))
    );
  }, [data?.materials, searchKeyword]);

  // 從標題自動解析科目名稱
  // 規則：擷取《》或〔〕或【】內的文字；若無括號，取最後一個「・」或「 」後的文字
  const extractSubjectName = (title: string): string | null => {
    // 優先擷取《》內的文字
    const angleMatch = title.match(/[《〈【\[「]([^》〉】\]」]{1,20})[》〉】\]」]/);
    if (angleMatch) return angleMatch[1];
    // 其次擷取最後一個「・」或「·」後的文字（去除前後空白）
    const dotParts = title.split(/[・·]/);
    if (dotParts.length > 1) {
      const last = dotParts[dotParts.length - 1].trim();
      if (last.length > 0 && last.length <= 20) return last;
    }
    return null;
  };

  // 分類圖標
  const getCategoryIcon = (category: Category) => {
    switch (category) {
      case "lecture":
        return <BookOpen className="w-6 h-6" />;
      case "exam":
        return <FileText className="w-6 h-6" />;
      case "course":
        return <GraduationCap className="w-6 h-6" />;
      default:
        return <FolderOpen className="w-6 h-6" />;
    }
  };

  // 分類名稱
  const getCategoryName = (category: Category) => {
    switch (category) {
      case "lecture":
        return "講義";
      case "exam":
        return "考題";
      case "course":
        return "課程";
      default:
        return "其他";
    }
  };

  // 分類顏色
  const getCategoryColor = (category: Category) => {
    switch (category) {
      case "lecture":
        return "text-blue-600 bg-blue-50";
      case "exam":
        return "text-green-600 bg-green-50";
      case "course":
        return "text-purple-600 bg-purple-50";
      default:
        return "text-gray-600 bg-gray-50";
    }
  };

  return (
    <div className="container mx-auto py-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2">學習資料</h1>
        <p className="text-muted-foreground">選擇學習資料，開始與 AI 學習助教互動學習</p>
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
        <Button
          variant={selectedCategory === "all" ? "default" : "outline"}
          onClick={() => setSelectedCategory("all")}
        >
          全部
        </Button>
        <Button
          variant={selectedCategory === "lecture" ? "default" : "outline"}
          onClick={() => setSelectedCategory("lecture")}
        >
          <BookOpen className="w-4 h-4 mr-2" />
          講義
        </Button>
        <Button
          variant={selectedCategory === "exam" ? "default" : "outline"}
          onClick={() => setSelectedCategory("exam")}
        >
          <FileText className="w-4 h-4 mr-2" />
          考題
        </Button>
        <Button
          variant={selectedCategory === "course" ? "default" : "outline"}
          onClick={() => setSelectedCategory("course")}
        >
          <GraduationCap className="w-4 h-4 mr-2" />
          課程
        </Button>
        <Button
          variant={selectedCategory === "other" ? "default" : "outline"}
          onClick={() => setSelectedCategory("other")}
        >
          <FolderOpen className="w-4 h-4 mr-2" />
          其他
        </Button>
      </div>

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
            {searchKeyword.trim() ? `找不到包含「${searchKeyword}」的學習資料` : "目前沒有可用的學習資料"}
          </div>
          {searchKeyword.trim() ? (
            <Button variant="outline" size="sm" onClick={() => setSearchKeyword("")}>
              清除搜尋
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">請聯繫老師上傳學習資料</p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredMaterials.map((material) => (
            <Card
              key={material.id}
              className="hover:shadow-lg transition-shadow cursor-pointer"
              onClick={() => setLocation(`/learning/${material.id}`)}
            >
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className={`p-3 rounded-lg ${getCategoryColor(material.category)}`}>
                    {getCategoryIcon(material.category)}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {material.pageCount || 0} 頁
                  </span>
                </div>
                <CardTitle className="mt-4 text-base leading-snug">{material.title}</CardTitle>
                {/* 科目名稱醒目顯示：優先顯示管理員設定的科目名稱，其次自動解析 */}
                {(material.subjectName || extractSubjectName(material.title)) && (
                  <div className="mt-1">
                    <span className="text-lg font-bold text-primary">
                      {material.subjectName || extractSubjectName(material.title)}
                    </span>
                  </div>
                )}
                <CardDescription className="mt-1">
                  <span className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded ${getCategoryColor(material.category)}`}>
                    {getCategoryName(material.category)}
                  </span>
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">
                    {new Date(material.createdAt).toLocaleDateString()}
                  </span>
                  <Button variant="ghost" size="sm">
                    開始學習
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
