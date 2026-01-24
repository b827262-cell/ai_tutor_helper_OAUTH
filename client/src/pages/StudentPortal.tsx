import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BookOpen, BarChart3, AlertCircle, Home, Loader2 } from "lucide-react";
import { AnnouncementList } from "@/components/AnnouncementList";
import { useLocation } from "wouter";
import { getLoginUrl } from "@/const";
import { useEffect } from "react";

export default function StudentPortal() {
  const { user, loading } = useAuth();
  const [, setLocation] = useLocation();

  // 登入檢查
  useEffect(() => {
    if (!loading && !user) {
      window.location.href = getLoginUrl();
    }
  }, [user, loading]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin" />
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-muted">
      <div className="container mx-auto py-12 px-4">
        {/* 標題區域 */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold mb-2">學員後台</h1>
            <p className="text-muted-foreground">
              歡迎回來，{user.name}！開始你的學習之旅
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={() => setLocation("/")} title="返回首頁">
            <Home className="w-5 h-5" />
          </Button>
        </div>

        {/* 功能卡片 */}
        <div className="grid md:grid-cols-3 gap-6">
          {/* 考試練題系統 */}
          <Card className="hover:shadow-lg transition-shadow cursor-pointer" onClick={() => setLocation("/student/exam")}>
            <CardHeader>
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                <BookOpen className="w-6 h-6 text-primary" />
              </div>
              <CardTitle>考試練題系統</CardTitle>
              <CardDescription>
                選擇科目和題目數量，開始練習考試
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button className="w-full">開始練習</Button>
            </CardContent>
          </Card>

          {/* 學習統計 */}
          <Card className="hover:shadow-lg transition-shadow cursor-pointer" onClick={() => setLocation("/student/stats")}>
            <CardHeader>
              <div className="w-12 h-12 rounded-full bg-blue-500/10 flex items-center justify-center mb-4">
                <BarChart3 className="w-6 h-6 text-blue-500" />
              </div>
              <CardTitle>學習統計</CardTitle>
              <CardDescription>
                查看你的學習進度和成績趨勢
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" className="w-full">查看統計</Button>
            </CardContent>
          </Card>

          {/* 錯題本 */}
          <Card className="hover:shadow-lg transition-shadow cursor-pointer" onClick={() => setLocation("/student/wrong-questions")}>
            <CardHeader>
              <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center mb-4">
                <AlertCircle className="w-6 h-6 text-red-500" />
              </div>
              <CardTitle>錯題本</CardTitle>
              <CardDescription>
                複習你的錯題，加強薄弱環節
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" className="w-full">查看錯題</Button>
            </CardContent>
          </Card>
        </div>

        {/* 公告欄 */}
        <div className="mt-12">
          <AnnouncementList />
        </div>

        {/* 快速統計 */}
        <div className="mt-12">
          <h2 className="text-2xl font-bold mb-6">快速統計</h2>
          <div className="grid md:grid-cols-4 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">總練習次數</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">0</div>
                <p className="text-xs text-muted-foreground mt-1">累計練習次數</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">總題目數</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">0</div>
                <p className="text-xs text-muted-foreground mt-1">累計作答題目</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">平均正確率</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">0%</div>
                <p className="text-xs text-muted-foreground mt-1">整體答題正確率</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">錯題數量</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold text-red-500">0</div>
                <p className="text-xs text-muted-foreground mt-1">待複習錯題</p>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
