import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BookOpen, ArrowLeft, FileText, Calendar, GraduationCap, MessageSquare, Lightbulb } from "lucide-react";

export function KnowledgeLearning() {
  // 獲取類科列表
  const { data, isLoading } = trpc.knowledgeLearning.listCategories.useQuery();
  const categories = data?.categories || [];

  return (
    <div className="min-h-screen bg-background">
      {/* 頁面標題 */}
      <div className="border-b bg-card">
        <div className="container py-6">
          <Link href="/student">
            <Button variant="ghost" size="sm" className="mb-4">
              <ArrowLeft className="w-4 h-4 mr-2" />
              返回智能專區
            </Button>
          </Link>
          <div className="flex items-center gap-3">
            <div className="p-3 bg-primary/10 rounded-lg">
              <GraduationCap className="w-6 h-6 text-primary" />
            </div>
            <div>
              <h1 className="text-3xl font-bold">AI 智能課堂</h1>
              <p className="text-muted-foreground mt-1">
                你的個人化學習夥伴
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 理念說明 */}
      <div className="container py-8">
        <Card className="bg-gradient-to-br from-primary/5 via-background to-background border-primary/20">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Lightbulb className="w-5 h-5 text-primary" />
              <CardTitle>學習理念</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-muted-foreground leading-relaxed">
              這不只是一個知識檢索工具，而是一位智能導師。我們相信，真正的學習不是被動地接收資訊，而是透過結構化引導和互動式提問，深入理解每個概念。
            </p>
            
            <div className="grid md:grid-cols-2 gap-4 mt-6">
              <div className="p-4 bg-card rounded-lg border">
                <div className="flex items-center gap-2 mb-2">
                  <BookOpen className="w-5 h-5 text-primary" />
                  <h3 className="font-semibold">📚 引導學習模式</h3>
                </div>
                <p className="text-sm text-muted-foreground">
                  AI 會根據知識庫內容，為你規劃完整的學習路徑，從基礎到進階循序漸進，並透過提問引導你思考。
                </p>
              </div>
              
              <div className="p-4 bg-card rounded-lg border">
                <div className="flex items-center gap-2 mb-2">
                  <MessageSquare className="w-5 h-5 text-primary" />
                  <h3 className="font-semibold">💬 自由提問模式</h3>
                </div>
                <p className="text-sm text-muted-foreground">
                  快速檢索特定問題，適合複習或查詢特定知識點。
                </p>
              </div>
            </div>

            <div className="mt-4 p-4 bg-muted/50 rounded-lg">
              <p className="text-sm text-muted-foreground">
                <strong>教學方法：</strong>我們採用「蘇格拉底式教學法」，不直接給答案，而是透過提問引導你思考。同時結合「費曼學習法」，要求你用自己的話解釋概念，確保真正理解而非死記硬背。
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 類科列表 */}
      <div className="container pb-8">
        <h2 className="text-2xl font-bold mb-6">選擇學習主題</h2>
        
        {isLoading ? (
          <div className="text-center py-12 text-muted-foreground">
            載入中...
          </div>
        ) : categories.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center">
              <BookOpen className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
              <h3 className="text-lg font-medium mb-2">尚無知識庫內容</h3>
              <p className="text-muted-foreground mb-4">
                請先在知識庫管理中上傳文檔並設定分類
              </p>
              <Link href="/admin/knowledge-base">
                <Button>
                  前往知識庫管理
                </Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {categories.map((category) => (
              <Card
                key={category.id}
                className="hover:shadow-lg transition-shadow group"
              >
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: category.color || "#3b82f6" }}
                      />
                      <CardTitle className="text-xl">
                        {category.displayName || category.name}
                      </CardTitle>
                    </div>
                  </div>
                  {category.description && (
                    <CardDescription className="mt-2">
                      {category.description}
                    </CardDescription>
                  )}
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {/* 統計資訊 */}
                    <div className="flex items-center gap-4 text-sm text-muted-foreground">
                      <div className="flex items-center gap-1">
                        <FileText className="w-4 h-4" />
                        <span>{category.documentCount} 份文檔</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Calendar className="w-4 h-4" />
                        <span>
                          {new Date(category.lastUpdatedAt).toLocaleDateString('zh-TW')}
                        </span>
                      </div>
                    </div>

                    {/* 學習模式按鈕 */}
                    <div className="grid grid-cols-2 gap-2">
                      <Link href={`/student/guided-learning/${category.id}`}>
                        <Button variant="default" size="sm" className="w-full">
                          <BookOpen className="w-4 h-4 mr-1" />
                          引導學習
                        </Button>
                      </Link>
                      <Link href={`/student/knowledge-learning/${category.id}`}>
                        <Button variant="outline" size="sm" className="w-full">
                          <MessageSquare className="w-4 h-4 mr-1" />
                          自由提問
                        </Button>
                      </Link>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
