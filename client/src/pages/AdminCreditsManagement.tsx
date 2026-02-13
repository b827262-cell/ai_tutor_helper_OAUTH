import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { Loader2, Coins, Plus } from "lucide-react";
import { useState } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { AdminNavbar } from "@/components/AdminNavbar";

export default function AdminCreditsManagement() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const [userId, setUserId] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");

  const addCreditsMutation = trpc.credits.adminAddCredits.useMutation({
    onSuccess: (data) => {
      toast.success(data.message);
      setUserId("");
      setAmount("");
      setDescription("");
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const userIdNum = parseInt(userId);
    const amountNum = parseInt(amount);

    if (isNaN(userIdNum) || userIdNum <= 0) {
      toast.error("請輸入有效的用戶 ID");
      return;
    }

    if (isNaN(amountNum) || amountNum <= 0) {
      toast.error("請輸入有效的點數數量");
      return;
    }

    addCreditsMutation.mutate({
      userId: userIdNum,
      amount: amountNum,
      description: description || undefined,
    });
  };

  // 檢查是否為管理員
  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin" />
      </div>
    );
  }

  if (user.role !== "admin") {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Card>
          <CardContent className="pt-6">
            <h2 className="text-xl font-bold mb-2">權限不足</h2>
            <p className="text-muted-foreground mb-4">您沒有權限訪問管理員後台</p>
            <Button onClick={() => setLocation("/")}>返回首頁</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <AdminNavbar />

      <div className="container mx-auto px-4 py-8">
        <div className="mb-6">
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Coins className="w-8 h-8 text-primary" />
            點數管理
          </h1>
          <p className="text-muted-foreground mt-2">
            為用戶手動增加點數
          </p>
        </div>

        <div className="max-w-2xl">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Plus className="w-5 h-5" />
                增加用戶點數
              </CardTitle>
              <CardDescription>
                請輸入用戶 ID 和要增加的點數數量
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="userId">用戶 ID</Label>
                  <Input
                    id="userId"
                    type="number"
                    placeholder="請輸入用戶 ID"
                    value={userId}
                    onChange={(e) => setUserId(e.target.value)}
                    required
                  />
                  <p className="text-sm text-muted-foreground">
                    可以在用戶列表中查看用戶 ID
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="amount">點數數量</Label>
                  <Input
                    id="amount"
                    type="number"
                    placeholder="請輸入要增加的點數"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                    min="1"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="description">備註說明（選填）</Label>
                  <Textarea
                    id="description"
                    placeholder="例如：補償點數、活動贈送等"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={3}
                  />
                </div>

                <Button
                  type="submit"
                  className="w-full"
                  disabled={addCreditsMutation.isPending}
                >
                  {addCreditsMutation.isPending ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      處理中...
                    </>
                  ) : (
                    <>
                      <Plus className="w-4 h-4 mr-2" />
                      增加點數
                    </>
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="mt-6">
            <CardHeader>
              <CardTitle>點數系統說明</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p>• 首次登入用戶自動獲得 100 點</p>
              <p>• 上傳圖片問問題：扣 1 點</p>
              <p>• 考題 AI 解析：扣 1 點</p>
              <p>• 資料學習截圖：扣 1 點</p>
              <p>• 智能課堂上傳圖片：扣 1 點</p>
              <p className="text-muted-foreground mt-4">
                管理者可以在此頁面為用戶手動增加點數，所有交易記錄都會被保存。
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
