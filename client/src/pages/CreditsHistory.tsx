import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, TrendingUp, TrendingDown, Coins } from "lucide-react";
import { Link } from "wouter";

export default function CreditsHistory() {
  const [typeFilter, setTypeFilter] = useState<string>("all");
  
  // 獲取點數餘額
  const creditsQuery = trpc.credits.getBalance.useQuery();
  
  // 獲取點數交易記錄
  const transactionsQuery = trpc.credits.getTransactions.useQuery({
    limit: 100,
  });
  
  // 過濾交易記錄
  const filteredTransactions = transactionsQuery.data?.transactions?.filter((tx) => {
    if (typeFilter === "all") return true;
    if (typeFilter === "income") return tx.amount > 0;
    if (typeFilter === "expense") return tx.amount < 0;
    return true;
  }) || [];
  
  // 交易類型顯示名稱
  const getTypeLabel = (type: string) => {
    const labels: Record<string, string> = {
      initial_grant: "首次贈送",
      admin_add: "管理者加點",
      purchase: "購買點數",
      daily_reset: "每日重置",
      image_upload: "上傳圖片",
      ai_analysis: "AI 解析",
      learning_screenshot: "學習截圖",
      classroom_upload: "智能課堂上傳",
      chapter_image_upload: "章節圖片上傳",
      regenerate_outline: "重新生成大綱",
      regenerate_quiz: "重新生成考題",
    };
    return labels[type] || type;
  };
  
  return (
    <div className="container max-w-4xl py-8">
      {/* 返回按鈕 */}
      <Link href="/">
        <Button variant="ghost" size="sm" className="mb-4">
          <ArrowLeft className="w-4 h-4 mr-2" />
          返回首頁
        </Button>
      </Link>
      
      {/* 點數餘額卡片 */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Coins className="w-5 h-5 text-primary" />
            點數餘額
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-4">
            <div className="text-center">
              <p className="text-sm text-muted-foreground mb-1">總點數</p>
              <p className="text-2xl font-bold text-primary">
                {creditsQuery.data?.balance ?? 0}
              </p>
            </div>
            <div className="text-center">
              <p className="text-sm text-muted-foreground mb-1">永久點數</p>
              <p className="text-2xl font-bold">
                {creditsQuery.data?.permanentCredits ?? 0}
              </p>
            </div>
            <div className="text-center">
              <p className="text-sm text-muted-foreground mb-1">每日點數</p>
              <p className="text-2xl font-bold">
                {creditsQuery.data?.dailyCredits ?? 0}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
      
      {/* 交易記錄 */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>點數歷史</CardTitle>
              <CardDescription>查看您的點數交易記錄</CardDescription>
            </div>
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-32">
                <SelectValue placeholder="篩選類型" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部</SelectItem>
                <SelectItem value="income">收入</SelectItem>
                <SelectItem value="expense">支出</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {transactionsQuery.isLoading ? (
            <div className="text-center py-8 text-muted-foreground">載入中...</div>
          ) : filteredTransactions.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">暫無交易記錄</div>
          ) : (
            <div className="space-y-4">
              {filteredTransactions.map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center justify-between p-4 border rounded-lg hover:bg-accent/50 transition-colors"
                >
                  <div className="flex items-center gap-4">
                    <div className={`p-2 rounded-full ${tx.amount > 0 ? 'bg-green-100 dark:bg-green-900/30' : 'bg-red-100 dark:bg-red-900/30'}`}>
                      {tx.amount > 0 ? (
                        <TrendingUp className="w-4 h-4 text-green-600 dark:text-green-400" />
                      ) : (
                        <TrendingDown className="w-4 h-4 text-red-600 dark:text-red-400" />
                      )}
                    </div>
                    <div>
                      <p className="font-medium">{getTypeLabel(tx.type)}</p>
                      <p className="text-sm text-muted-foreground">
                        {tx.description || "無描述"}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {new Date(tx.createdAt).toLocaleString("zh-TW")}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className={`text-lg font-bold ${tx.amount > 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                      {tx.amount > 0 ? '+' : ''}{tx.amount}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      餘額: {tx.balanceAfter}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
