/**
 * 學生學習資料列表頁面
 * 學生可以查看公開的學習資料，按分類篩選，點擊進入學習頁面
 */

import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BookOpen, FileText, GraduationCap, FolderOpen, ArrowRight } from "lucide-react";
import { useLocation } from "wouter";

type Category = "lecture" | "exam" | "course" | "other";

export default function LearningMaterialsList() {
  const [, setLocation] = useLocation();
  const [selectedCategory, setSelectedCategory] = useState<Category | "all">("all");

  // 獲取學習資料列表
  const { data, isLoading } = trpc.learningMaterials.list.useQuery({
    category: selectedCategory === "all" ? undefined : selectedCategory,
  });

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

      {/* 資料列表 */}
      {isLoading ? (
        <div className="text-center py-12">載入中...</div>
      ) : data?.materials.length === 0 ? (
        <div className="text-center py-12">
          <div className="text-muted-foreground mb-4">目前沒有可用的學習資料</div>
          <p className="text-sm text-muted-foreground">請聯繫老師上傳學習資料</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {data?.materials.map((material) => (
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
                <CardTitle className="mt-4">{material.title}</CardTitle>
                <CardDescription>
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
