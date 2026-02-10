import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BookOpen, ArrowLeft, FileText, Calendar } from "lucide-react";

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
              <BookOpen className="w-6 h-6 text-primary" />
            </div>
            <div>
              <h1 className="text-3xl font-bold">知識庫學習</h1>
              <p className="text-muted-foreground mt-1">
                選擇類科，開始 AI 引導式學習之旅
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 類科列表 */}
      <div className="container py-8">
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
                className="hover:shadow-lg transition-shadow cursor-pointer group"
              >
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: category.color || "#3b82f6" }}
                      />
                      <CardTitle className="text-xl group-hover:text-primary transition-colors">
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

                    {/* 開始學習按鈕 */}
                    <Link href={`/student/knowledge-learning/${category.id}`}>
                      <Button className="w-full" size="lg">
                        <BookOpen className="w-4 h-4 mr-2" />
                        開始學習
                      </Button>
                    </Link>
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
