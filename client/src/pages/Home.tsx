import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getLoginUrl } from "@/const";
import { BarChart3, Bot, Brain, Cloud, FileText, Home as HomeIcon, MessageSquare, Settings, Zap } from "lucide-react";
import { useLocation } from "wouter";

export default function Home() {
  const { user, loading } = useAuth();
  const [, setLocation] = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-muted">
      {/* 導航欄 */}
      <nav className="border-b border-border bg-background/80 backdrop-blur-sm">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bot className="w-8 h-8 text-primary" />
            <h1 className="text-2xl font-bold">AI課輔助教</h1>
          </div>
          <div className="flex items-center gap-4">
            {user && <span className="text-sm text-muted-foreground">歡迎, {user.name}</span>}
            {user?.role === 'admin' && (
              <Button variant="outline" onClick={() => setLocation("/admin")}>
                <Settings className="w-4 h-4 mr-2" />
                管理後台
              </Button>
            )}
            <Button onClick={() => setLocation("/chat")}>
              <MessageSquare className="w-4 h-4 mr-2" />
              開始對話
            </Button>
          </div>
        </div>
      </nav>

      {/* 主要內容 */}
      <main className="container mx-auto px-4 py-16">
        {/* Hero區域 */}
        <div className="text-center mb-16">
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-primary/10 mb-6">
            <Brain className="w-10 h-10 text-primary" />
          </div>
          <h2 className="text-4xl md:text-5xl font-bold mb-4">
            智能課輔，隨時隨地
          </h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto mb-4">
            採用 <span className="font-semibold text-primary">GPT-4o</span> 最強大模型，提供專業的多科目解題服務。
            支援數學、物理、化學、統計、經濟、會計等科目。
          </p>
          <p className="text-sm text-muted-foreground mb-8">
            🎉 <span className="font-medium text-primary">完全免費使用</span>，只需維持 Manus 訂閱，無需額外付費
          </p>
          <Button size="lg" onClick={() => setLocation("/chat")}>
            <MessageSquare className="w-5 h-5 mr-2" />
            立即開始
          </Button>
        </div>

        {/* 功能特色 */}
        <div className="grid md:grid-cols-2 gap-6 mb-16 max-w-3xl mx-auto">
          <Card>
            <CardHeader>
              <div className="w-12 h-12 rounded-lg bg-primary/10 flex items-center justify-center mb-4">
                <Cloud className="w-6 h-6 text-primary" />
              </div>
              <CardTitle>Manus AI (GPT-4o)</CardTitle>
              <CardDescription>
                最強大的雲端模型，免費使用（包含在 Manus 訂閱中），提供卓越的推理和解題能力
              </CardDescription>
            </CardHeader>
          </Card>

          <Card className="cursor-pointer hover:border-primary transition-colors" onClick={() => setLocation("/dashboard")}>
            <CardHeader>
              <div className="w-12 h-12 rounded-lg bg-primary/10 flex items-center justify-center mb-4">
                <BarChart3 className="w-6 h-6 text-primary" />
              </div>
              <CardTitle>學習統計</CardTitle>
              <CardDescription>
                查看你的學習時間、解題數量、科目分布等統計資訊，追蹤學習進度
              </CardDescription>
            </CardHeader>
          </Card>

          <Card>
            <CardHeader>
              <div className="w-12 h-12 rounded-lg bg-primary/10 flex items-center justify-center mb-4">
                <FileText className="w-6 h-6 text-primary" />
              </div>
              <CardTitle>多格式支援</CardTitle>
              <CardDescription>
                支援圖片、PDF、Word、文字檔案上傳，自動提取題目內容
              </CardDescription>
            </CardHeader>
          </Card>
        </div>

        {/* 使用流程 */}
        <div className="max-w-4xl mx-auto">
          <h3 className="text-2xl font-bold text-center mb-8">簡單三步驟</h3>
          <div className="grid md:grid-cols-3 gap-8">
            <div className="text-center">
              <div className="w-16 h-16 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-2xl font-bold mx-auto mb-4">
                1
              </div>
              <h4 className="font-semibold mb-2">建立對話</h4>
              <p className="text-sm text-muted-foreground">
                點擊「新對話」開始，選擇AI模式
              </p>
            </div>

            <div className="text-center">
              <div className="w-16 h-16 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-2xl font-bold mx-auto mb-4">
                2
              </div>
              <h4 className="font-semibold mb-2">上傳題目</h4>
              <p className="text-sm text-muted-foreground">
                上傳圖片或文件，或直接輸入問題
              </p>
            </div>

            <div className="text-center">
              <div className="w-16 h-16 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-2xl font-bold mx-auto mb-4">
                3
              </div>
              <h4 className="font-semibold mb-2">獲得解答</h4>
              <p className="text-sm text-muted-foreground">
                AI提供詳細解題步驟和說明
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* 頁尾 */}
      <footer className="border-t border-border mt-16">
        <div className="container mx-auto px-4 py-8 text-center text-sm text-muted-foreground">
          <p>AI課輔助教系統 - 讓學習更輕鬆</p>
        </div>
      </footer>
    </div>
  );
}
