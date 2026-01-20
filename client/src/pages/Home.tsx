import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getLoginUrl } from "@/const";
import { Upload, FileText, Image, FileCode, BookOpen, History } from "lucide-react";
import { Link } from "wouter";

export default function Home() {
  const { user, loading, isAuthenticated } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">載入中...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-background to-secondary">
        <Card className="w-full max-w-md mx-4">
          <CardHeader className="text-center">
            <div className="mx-auto mb-4 w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center">
              <BookOpen className="w-8 h-8 text-primary" />
            </div>
            <CardTitle className="text-3xl">AI課輔助教系統</CardTitle>
            <CardDescription className="text-base mt-2">
              上傳題目，獲得詳細解答
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2 text-sm text-muted-foreground">
              <div className="flex items-center gap-2">
                <Upload className="w-4 h-4 text-primary" />
                <span>支援圖片、PDF、WORD、TXT格式</span>
              </div>
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-primary" />
                <span>AI自動拆解多題並逐步解答</span>
              </div>
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-primary" />
                <span>保存歷史記錄，隨時查看</span>
              </div>
            </div>
            <Button asChild className="w-full" size="lg">
              <a href={getLoginUrl()}>登入開始使用</a>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="container py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center">
                <BookOpen className="w-6 h-6 text-primary" />
              </div>
              <div>
                <h1 className="text-xl font-bold">AI課輔助教</h1>
                <p className="text-sm text-muted-foreground">智能解題助手</p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <span className="text-sm text-muted-foreground">
                歡迎，{user?.name || user?.email}
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="container py-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
          <Link href="/upload">
            <Card className="hover:border-primary transition-colors cursor-pointer h-full">
              <CardHeader>
                <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center mb-3">
                  <Upload className="w-6 h-6 text-primary" />
                </div>
                <CardTitle>上傳題目</CardTitle>
                <CardDescription>
                  上傳圖片、PDF、WORD或TXT檔案，AI將自動識別並解答
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href="/questions">
            <Card className="hover:border-primary transition-colors cursor-pointer h-full">
              <CardHeader>
                <div className="w-12 h-12 bg-accent/10 rounded-lg flex items-center justify-center mb-3">
                  <FileText className="w-6 h-6 text-accent" />
                </div>
                <CardTitle>題目歷史</CardTitle>
                <CardDescription>
                  查看所有已上傳的題目和解答記錄
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href="/tags">
            <Card className="hover:border-primary transition-colors cursor-pointer h-full">
              <CardHeader>
                <div className="w-12 h-12 bg-secondary/50 rounded-lg flex items-center justify-center mb-3">
                  <FileCode className="w-6 h-6 text-muted-foreground" />
                </div>
                <CardTitle>分類管理</CardTitle>
                <CardDescription>
                  按科目、難度、題型管理題目
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>支援的檔案格式</CardTitle>
            <CardDescription>系統支援以下格式的題目上傳</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="flex items-center gap-3 p-3 bg-secondary/30 rounded-lg">
                <Image className="w-5 h-5 text-primary" />
                <div>
                  <p className="font-medium text-sm">圖片</p>
                  <p className="text-xs text-muted-foreground">JPG, PNG</p>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 bg-secondary/30 rounded-lg">
                <FileText className="w-5 h-5 text-primary" />
                <div>
                  <p className="font-medium text-sm">PDF</p>
                  <p className="text-xs text-muted-foreground">文件檔案</p>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 bg-secondary/30 rounded-lg">
                <FileCode className="w-5 h-5 text-primary" />
                <div>
                  <p className="font-medium text-sm">WORD</p>
                  <p className="text-xs text-muted-foreground">DOC, DOCX</p>
                </div>
              </div>
              <div className="flex items-center gap-3 p-3 bg-secondary/30 rounded-lg">
                <FileText className="w-5 h-5 text-primary" />
                <div>
                  <p className="font-medium text-sm">文字</p>
                  <p className="text-xs text-muted-foreground">TXT</p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
