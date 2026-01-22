import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getLoginUrl } from "@/const";
import { BarChart3, Bot, Brain, Cloud, FileText, Home as HomeIcon, MessageSquare, Settings, Zap, BookOpen, TrendingUp, AlertCircle } from "lucide-react";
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
            <h1 className="text-2xl font-bold">iBrain智能助教</h1>
          </div>
          <div className="flex items-center gap-4">
            {user && <span className="text-sm text-muted-foreground">歡迎, {user.name}</span>}
            {user?.role === 'admin' && (
              <Button variant="outline" onClick={() => setLocation("/admin")}>
                <Settings className="w-4 h-4 mr-2" />
                管理後台
              </Button>
            )}
            <Button variant="outline" onClick={() => setLocation("/practice")}>
              <BookOpen className="w-4 h-4 mr-2" />
              考題練習
            </Button>
            <Button variant="outline" onClick={() => setLocation("/stats")}>
              <TrendingUp className="w-4 h-4 mr-2" />
              學習統計
            </Button>
            <Button variant="outline" onClick={() => setLocation("/wrong-questions")}>
              <AlertCircle className="w-4 h-4 mr-2" />
              錯題本
            </Button>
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
          <h2 className="text-4xl md:text-5xl font-bold mb-6">
            iBrain智能助教
          </h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto mb-8">
            隨身的智能助教，24 小時不間斷。採用 <span className="font-semibold text-primary">引導式學習法</span>，不直接給答案，引導你思考，隨時隨地學習。
          </p>
          <Button size="lg" onClick={() => setLocation("/chat")}>
            <MessageSquare className="w-5 h-5 mr-2" />
            立即開始
          </Button>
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
