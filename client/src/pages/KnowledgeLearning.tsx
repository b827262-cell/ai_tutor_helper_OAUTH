import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { BookOpen, MessageSquare, ArrowLeft, Sparkles } from "lucide-react";
import { useLocation } from "wouter";
import { AIChatBox } from "@/components/AIChatBox";

export function KnowledgeLearning() {
  const [, setLocation] = useLocation();
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<number[]>([]);
  const [isChatOpen, setIsChatOpen] = useState(false);

  // 查詢分類列表
  const { data: categoriesData, isLoading: isLoadingCategories } = 
    trpc.cloudKnowledgeBase.listCategories.useQuery();

  // 查詢文檔列表（用於顯示每個分類下有多少文檔）
  const { data: documentsData, isLoading: isLoadingDocuments } = 
    trpc.cloudKnowledgeBase.listDocuments.useQuery({});

  const categories = categoriesData?.categories || [];
  const documents = documentsData?.documents || [];

  // 計算每個分類下的文檔數量
  const getCategoryDocumentCount = (categoryId: number) => {
    return documents.filter(doc => doc.categoryId === categoryId).length;
  };

  // 處理分類選擇
  const handleCategoryToggle = (categoryId: number) => {
    setSelectedCategoryIds(prev => 
      prev.includes(categoryId)
        ? prev.filter(id => id !== categoryId)
        : [...prev, categoryId]
    );
  };

  // 開始學習
  const handleStartLearning = () => {
    if (selectedCategoryIds.length === 0) {
      alert("請至少選擇一個分類");
      return;
    }
    setIsChatOpen(true);
  };

  // 獲取選中分類的關鍵字
  const getSelectedKeywords = () => {
    const keywords: string[] = [];
    selectedCategoryIds.forEach(id => {
      const category = categories.find(c => c.id === id);
      if (category?.keywords) {
        try {
          const parsedKeywords = JSON.parse(category.keywords);
          keywords.push(...parsedKeywords);
        } catch (e) {
          console.error("Failed to parse keywords:", e);
        }
      }
    });
    return keywords;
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
              <p className="text-sm text-muted-foreground">
                選擇學習範圍，AI 會根據關鍵字智能匹配相關內容
              </p>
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
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-primary" />
                  <span>AI 會根據您的問題自動匹配分類關鍵字，優先搜尋相關內容</span>
                </div>
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isLoadingCategories || isLoadingDocuments ? (
                <div className="text-center py-8 text-muted-foreground">載入中...</div>
              ) : categories.length > 0 ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {categories.map((category: any) => {
                      const docCount = getCategoryDocumentCount(category.id);
                      const isSelected = selectedCategoryIds.includes(category.id);
                      const keywords = category.keywords ? JSON.parse(category.keywords) : [];
                      
                      return (
                        <div
                          key={category.id}
                          className={`p-4 border rounded-lg cursor-pointer transition-all ${
                            isSelected 
                              ? "border-primary bg-primary/5" 
                              : "hover:bg-accent/50"
                          }`}
                          onClick={() => handleCategoryToggle(category.id)}
                        >
                          <div className="flex items-start gap-3">
                            <Checkbox
                              checked={isSelected}
                              onCheckedChange={() => handleCategoryToggle(category.id)}
                              onClick={(e) => e.stopPropagation()}
                            />
                            <div className="flex-1">
                              <h3 className="font-medium mb-1">{category.name}</h3>
                              {category.description && (
                                <p className="text-sm text-muted-foreground mb-2">
                                  {category.description}
                                </p>
                              )}
                              {keywords.length > 0 && (
                                <div className="flex flex-wrap gap-1 mb-2">
                                  {keywords.slice(0, 3).map((keyword: string, index: number) => (
                                    <Badge key={index} variant="outline" className="text-xs">
                                      {keyword}
                                    </Badge>
                                  ))}
                                  {keywords.length > 3 && (
                                    <Badge variant="outline" className="text-xs">
                                      +{keywords.length - 3}
                                    </Badge>
                                  )}
                                </div>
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
                      已選擇 {selectedCategoryIds.length} 個分類
                      {selectedCategoryIds.length > 0 && (
                        <span className="ml-2">
                          · {getSelectedKeywords().length} 個關鍵字
                        </span>
                      )}
                    </div>
                    <Button
                      onClick={handleStartLearning}
                      disabled={selectedCategoryIds.length === 0}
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
                  <CardDescription className="mt-2 flex items-center gap-2 flex-wrap">
                    <span>學習範圍：</span>
                    {selectedCategoryIds.map((id) => {
                      const category = categories.find(c => c.id === id);
                      return category ? (
                        <Badge key={id} variant="secondary">
                          {category.name}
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
                  categoryIds: selectedCategoryIds,
                  keywords: getSelectedKeywords(),
                }}
                placeholder="請問您想了解什麼？AI 會根據關鍵字智能搜尋相關內容..."
              />
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
