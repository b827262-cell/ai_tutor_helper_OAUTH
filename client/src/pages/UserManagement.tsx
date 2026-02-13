import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Search, Plus, Minus, Shield, User } from "lucide-react";

export default function UserManagement() {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [showAddCreditsDialog, setShowAddCreditsDialog] = useState(false);
  const [creditsAmount, setCreditsAmount] = useState("");
  const [creditsDescription, setCreditsDescription] = useState("");

  // 獲取所有用戶列表
  const { data: usersData, isLoading, refetch } = trpc.credits.getAllUsers.useQuery();
  const users = usersData?.users || [];

  // 管理者手動加點 mutation
  const addCreditsMutation = trpc.credits.adminAddCredits.useMutation({
    onSuccess: () => {
      toast.success("點數增加成功！");
      setShowAddCreditsDialog(false);
      setSelectedUser(null);
      setCreditsAmount("");
      setCreditsDescription("");
      refetch();
    },
    onError: (error) => {
      toast.error(`操作失敗：${error.message}`);
    },
  });

  // 篩選用戶
  const filteredUsers = users.filter((user) => {
    const query = searchQuery.toLowerCase();
    return (
      user.name?.toLowerCase().includes(query) ||
      user.nickname?.toLowerCase().includes(query) ||
      user.email?.toLowerCase().includes(query) ||
      user.openId?.toLowerCase().includes(query) ||
      user.id.toString().includes(query)
    );
  });

  // 處理加點
  const handleAddCredits = () => {
    if (!selectedUser) return;
    
    const amount = parseInt(creditsAmount);
    if (isNaN(amount) || amount <= 0) {
      toast.error("請輸入有效的點數數量（正整數）");
      return;
    }

    addCreditsMutation.mutate({
      userId: selectedUser.id,
      amount,
      description: creditsDescription || undefined,
    });
  };

  // 打開加點對話框
  const openAddCreditsDialog = (user: any) => {
    setSelectedUser(user);
    setShowAddCreditsDialog(true);
  };

  if (isLoading) {
    return (
      <div className="container mx-auto py-8">
        <Card>
          <CardContent className="py-8">
            <div className="text-center text-muted-foreground">載入中...</div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-8">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">用戶管理</CardTitle>
          <p className="text-sm text-muted-foreground">
            管理所有用戶的基本資訊和點數
          </p>
        </CardHeader>
        <CardContent>
          {/* 搜尋欄 */}
          <div className="mb-6">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
              <Input
                type="text"
                placeholder="搜尋用戶（ID、名稱、Email、OpenID）"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
          </div>

          {/* 用戶列表 */}
          <div className="border rounded-lg">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ID</TableHead>
                  <TableHead>名稱</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>角色</TableHead>
                  <TableHead className="text-right">總點數</TableHead>
                  <TableHead className="text-right">永久點數</TableHead>
                  <TableHead className="text-right">每日點數</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredUsers.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                      {searchQuery ? "找不到符合條件的用戶" : "目前沒有用戶"}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredUsers.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell className="font-mono text-sm">{user.id}</TableCell>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="font-medium">{user.name || user.nickname || "未設定"}</span>
                          {user.nickname && user.name && (
                            <span className="text-xs text-muted-foreground">{user.nickname}</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">{user.email || "-"}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          {user.role === "admin" ? (
                            <>
                              <Shield className="h-4 w-4 text-orange-500" />
                              <span className="text-orange-500 font-medium">管理員</span>
                            </>
                          ) : (
                            <>
                              <User className="h-4 w-4 text-muted-foreground" />
                              <span className="text-muted-foreground">用戶</span>
                            </>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-semibold">{user.totalCredits}</TableCell>
                      <TableCell className="text-right text-muted-foreground">{user.permanentCredits}</TableCell>
                      <TableCell className="text-right text-muted-foreground">{user.dailyCredits}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openAddCreditsDialog(user)}
                        >
                          <Plus className="h-4 w-4 mr-1" />
                          加點
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          {/* 統計資訊 */}
          <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card>
              <CardContent className="pt-6">
                <div className="text-center">
                  <div className="text-3xl font-bold text-primary">{users.length}</div>
                  <div className="text-sm text-muted-foreground mt-1">總用戶數</div>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <div className="text-center">
                  <div className="text-3xl font-bold text-orange-500">
                    {users.filter((u) => u.role === "admin").length}
                  </div>
                  <div className="text-sm text-muted-foreground mt-1">管理員</div>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <div className="text-center">
                  <div className="text-3xl font-bold text-green-500">
                    {users.reduce((sum, u) => sum + u.totalCredits, 0)}
                  </div>
                  <div className="text-sm text-muted-foreground mt-1">總點數</div>
                </div>
              </CardContent>
            </Card>
          </div>
        </CardContent>
      </Card>

      {/* 加點對話框 */}
      <Dialog open={showAddCreditsDialog} onOpenChange={setShowAddCreditsDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>增加點數</DialogTitle>
            <DialogDescription>
              為用戶 <span className="font-semibold">{selectedUser?.name || selectedUser?.nickname}</span> (ID: {selectedUser?.id}) 增加點數
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="amount">點數數量 *</Label>
              <Input
                id="amount"
                type="number"
                min="1"
                placeholder="請輸入要增加的點數"
                value={creditsAmount}
                onChange={(e) => setCreditsAmount(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="description">說明（選填）</Label>
              <Input
                id="description"
                type="text"
                placeholder="例如：活動贈送、補償點數"
                value={creditsDescription}
                onChange={(e) => setCreditsDescription(e.target.value)}
              />
            </div>
            <div className="bg-muted p-3 rounded-lg">
              <div className="text-sm space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">當前總點數：</span>
                  <span className="font-semibold">{selectedUser?.totalCredits}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">增加後：</span>
                  <span className="font-semibold text-green-600">
                    {selectedUser?.totalCredits + (parseInt(creditsAmount) || 0)}
                  </span>
                </div>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setShowAddCreditsDialog(false);
                setSelectedUser(null);
                setCreditsAmount("");
                setCreditsDescription("");
              }}
            >
              取消
            </Button>
            <Button
              onClick={handleAddCredits}
              disabled={addCreditsMutation.isPending || !creditsAmount}
            >
              {addCreditsMutation.isPending ? "處理中..." : "確認增加"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
