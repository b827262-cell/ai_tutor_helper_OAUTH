import { useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BookOpen, ArrowLeft, GraduationCap, Lightbulb, Eye, EyeOff } from "lucide-react";

export function KnowledgeLearning() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  // 管理員可切換「預覽學員視角」
  const [previewAsStudent, setPreviewAsStudent] = useState(false);

  // 獲取類科列表
  const { data, isLoading } = trpc.knowledgeLearning.listCategories.useQuery(
    { previewAsStudent: isAdmin ? previewAsStudent : false }
  );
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
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-primary/10 rounded-lg">
                <GraduationCap className="w-6 h-6 text-primary" />
              </div>
              <div>
                <h1 className="text-3xl font-bold">智能課堂</h1>
                <p className="text-muted-foreground mt-1">
                  全方位學科 AI 引導式教學
                </p>
              </div>
            </div>

            {/* 管理員：預覽學員視角切換按鈕 */}
            {isAdmin && (
              <div className="flex flex-col items-end gap-1">
                <Button
                  variant={previewAsStudent ? "default" : "outline"}
                  size="sm"
                  onClick={() => setPreviewAsStudent(prev => !prev)}
                  className={previewAsStudent ? "bg-amber-500 hover:bg-amber-600 text-white border-amber-500" : ""}
                >
                  {previewAsStudent ? (
                    <>
                      <EyeOff className="w-4 h-4 mr-2" />
                      退出學員視角
                    </>
                  ) : (
                    <>
                      <Eye className="w-4 h-4 mr-2" />
                      預覽學員視角
                    </>
                  )}
                </Button>
                {previewAsStudent && (
                  <span className="text-xs text-amber-600 font-medium">
                    ⚠ 目前顯示學員看到的科目
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 預覽模式提示橫幅 */}
      {isAdmin && previewAsStudent && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2">
          <div className="container flex items-center gap-2 text-amber-700 text-sm">
            <Eye className="w-4 h-4 flex-shrink-0" />
            <span>
              <strong>學員視角預覽模式</strong>：以下僅顯示學員可見的公開科目（已隱藏的科目不會出現）。
              <button
                onClick={() => setPreviewAsStudent(false)}
                className="ml-2 underline hover:no-underline"
              >
                返回管理員視角
              </button>
            </span>
          </div>
        </div>
      )}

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
              全方位學習平台，支援多種學科知識庫。透過結構化引導和互動式提問，幫助你深入理解知識應用，建立系統化的學習脈絡。
            </p>
            
            <div className="p-4 bg-card rounded-lg border mt-6">
              <div className="flex items-center gap-2 mb-2">
                <BookOpen className="w-5 h-5 text-primary" />
                <h3 className="font-semibold">📚 引導學習模式</h3>
              </div>
              <p className="text-sm text-muted-foreground">
                AI 會根據知識庫內容，為你規劃完整的學習路徑，從基礎到進階循序漸進，並透過提問引導你思考。如需自由提問，請使用首頁的對話框。
              </p>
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
        <h2 className="text-2xl font-bold mb-6">
          選擇學習科目
          {isAdmin && !previewAsStudent && (
            <span className="ml-3 text-sm font-normal text-muted-foreground">
              （管理員視角：顯示全部科目，包含隱藏的）
            </span>
          )}
        </h2>
        
        {isLoading ? (
          <div className="text-center py-12 text-muted-foreground">
            載入中...
          </div>
        ) : categories.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center">
              <BookOpen className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
              <h3 className="text-lg font-medium mb-2">
                {isAdmin && previewAsStudent ? '學員目前看不到任何科目' : '尚無開放的知識庫內容'}
              </h3>
              <p className="text-muted-foreground mb-4">
                {isAdmin && previewAsStudent
                  ? '所有科目均已隱藏或設為不公開，請至功能開關設定調整'
                  : isAdmin
                  ? '請先在知識庫管理中上傳文檔並設定分類，並將分類設為公開'
                  : '目前尚無開放的學習科目，請稍後再試'}
              </p>
              {isAdmin && (
                <div className="flex gap-2 justify-center">
                  <Link href="/admin/knowledge-base">
                    <Button variant="outline">前往知識庫管理</Button>
                  </Link>
                  <Link href="/admin/feature-toggles">
                    <Button variant="outline">功能開關設定</Button>
                  </Link>
                </div>
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {categories.map((category, index) => (
              <Card
                key={`${category.name}-${index}`}
                className={`hover:shadow-lg transition-shadow group ${
                  isAdmin && !previewAsStudent && String(category.isPublic) !== 'true'
                    ? 'opacity-60 border-dashed'
                    : ''
                }`}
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
                    {/* 管理員視角：顯示隱藏/未公開標籤 */}
                    {isAdmin && !previewAsStudent && String(category.isPublic) !== 'true' && (
                      <span className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full border">
                        未公開
                      </span>
                    )}
                  </div>
                  {category.description && (
                    <CardDescription className="mt-2">
                      {category.description}
                    </CardDescription>
                  )}
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {/* 學習模式按鈕 */}
                    <Link href={`/student/guided-learning/${encodeURIComponent(category.name)}`}>
                      <Button variant="default" size="default" className="w-full">
                        <BookOpen className="w-4 h-4 mr-2" />
                        開始引導學習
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
