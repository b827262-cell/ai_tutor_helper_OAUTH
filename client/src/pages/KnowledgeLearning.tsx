import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { BookOpen, MessageSquare, ArrowLeft } from "lucide-react";
import { useLocation } from "wouter";
import { AIChatBox } from "@/components/AIChatBox";

export function KnowledgeLearning() {
  const [, setLocation] = useLocation();
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [isChatOpen, setIsChatOpen] = useState(false);

  // 查詢分類列表
  const { data: categories, isLoading: isLoadingCategories } = 
    trpc.cloudKnowledgeBase.getCategories.useQuery();

  // 查詢文檔列表（用於顯示每個分類下有多少文檔）
  const { data: documents, isLoading: isLoadingDocuments } = 
    trpc.cloudKnowledgeBase.getDocuments.useQuery();

  // 計算每個分類下的文檔數量
  const getCategoryDocumentCount = (categoryName: string) => {
    if (!documents) return 0;
    return documents.filter(doc => doc.category === categoryName).length;
  };

  // 處理分類選擇
  const handleCategoryToggle = (categoryName: string) => {
    setSelectedCategories(prev => 
      prev.includes(categoryName)
        ? prev.filter(c => c !== categoryName)
        : [...prev, categoryName]
    );
  };

  // 開始學習
  const handleStartLearning = () => {
    if (selectedCategories.length === 0) {
      alert("請至少選擇一個分類");
      return;
    }
    setIsChatOpen(true);
  };

  return (
    <div className="min-h-screen bg-background">
      {/* 頂部導航 */}
      <div className="border-b bg-card">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center gap-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setLocation("/student")}
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              返回智能專區
            </Button>
            <div className="flex-1">
              <h1 className="text-2xl font-bold">知識庫學習</h1>
              <p className="text-sm text-muted-foreground">選擇學習範圍，AI 只在該範圍內搜尋</p>
            </div>
          </div>
        </div>
      </div>

      {/* 主內容 */}
      <div className="container mx-auto px-4 py-8">
        {!isChatOpen ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BookOpen className="w-5 h-5" />
                選擇學習範圍
              </CardTitle>
              <CardDescription>
                選擇您想要學習的知識庫分類，AI 將只在選定的分類中搜尋相關資料
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isLoadingCategories || isLoadingDocuments ? (
                <div className="text-center py-8 text-muted-foreground">載入中...</div>
              ) : categories && categories.length > 0 ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {categories.map((category) => {
                      const docCount = getCategoryDocumentCount(category.name);
                      const isSelected = selectedCategories.includes(category.name);
                      
                      return (
                        <div
                          key={category.id}
                          className={`p-4 border rounded-lg cursor-pointer transition-all ${
                            isSelected 
                              ? "border-primary bg-primary/5" 
                              : "hover:bg-accent/50"
                          }`}
                          onClick={() => handleCategoryToggle(category.name)}
                        >
                          <div className="flex items-start gap-3">
                            <Checkbox
                              checked={isSelected}
                              onCheckedChange={() => handleCategoryToggle(category.name)}
                              onClick={(e) => e.stopPropagation()}
                            />
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-1">
                                <div
                                  className="w-3 h-3 rounded-full"
                                  style={{ backgroundColor: category.color || "#3b82f6" }}
                                />
                                <h3 className="font-medium">{category.displayName}</h3>
                              </div>
                              {category.description && (
                                <p className="text-sm text-muted-foreground mb-2">
                                  {category.description}
                                </p>
                              )}
                              <Badge variant="secondary" className="text-xs">
                                {docCount} 個文檔
                              </Badge>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between pt-4 border-t">
                    <div className="text-sm text-muted-foreground">
                      已選擇 {selectedCategories.length} 個分類
                    </div>
                    <Button
                      onClick={handleStartLearning}
                      disabled={selectedCategories.length === 0}
                      size="lg"
                    >
                      <MessageSquare className="w-4 h-4 mr-2" />
                      開始學習
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="text-center py-8">
                  <p className="text-muted-foreground mb-4">尚無分類，請先在知識庫管理中創建分類</p>
                  <Button onClick={() => setLocation("/admin/knowledge-base")}>
                    前往知識庫管理
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <MessageSquare className="w-5 h-5" />
                    知識庫學習對話
                  </CardTitle>
                  <CardDescription className="mt-2">
                    學習範圍：
                    {selectedCategories.map((catName) => {
                      const category = categories?.find(c => c.name === catName);
                      return category ? (
                        <Badge key={catName} variant="secondary" className="ml-2">
                          {category.displayName}
                        </Badge>
                      ) : null;
                    })}
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  onClick={() => setIsChatOpen(false)}
                >
                  <ArrowLeft className="w-4 h-4 mr-2" />
                  重新選擇
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <AIChatBox
                context={{
                  type: "knowledge_learning",
                  categories: selectedCategories,
                }}
                placeholder="請問您想了解什麼？我會在選定的知識庫範圍內為您解答..."
              />
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
