import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Loader2, FolderOpen, FileText, CheckCircle2, XCircle, Cloud } from "lucide-react";
import { AdminNavbar } from "@/components/AdminNavbar";

export default function GoogleDriveSync() {
  const [accessToken, setAccessToken] = useState("");
  const [refreshToken, setRefreshToken] = useState("");
  const [selectedFolderId, setSelectedFolderId] = useState("");
  const [selectedFolderName, setSelectedFolderName] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("exam");
  const [isFolderDialogOpen, setIsFolderDialogOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncResults, setSyncResults] = useState<any[]>([]);

  // 取得 OAuth 授權 URL
  const { data: authUrlData } = trpc.googleDrive.getAuthUrl.useQuery();

  // 列出資料夾
  const { data: foldersData, refetch: refetchFolders } = trpc.googleDrive.listFolders.useQuery(
    { accessToken },
    { enabled: !!accessToken }
  );

  // 列出 PDF 檔案
  const { data: filesData } = trpc.googleDrive.listPdfFiles.useQuery(
    { accessToken, folderId: selectedFolderId },
    { enabled: !!accessToken && !!selectedFolderId }
  );

  // 立即執行同步
  const syncNowMutation = trpc.googleDrive.syncNow.useMutation({
    onSuccess: (data) => {
      toast.success(`同步完成！成功 ${data.successCount} 個，失敗 ${data.errorCount} 個`);
      setSyncResults(data.results);
      setIsSyncing(false);
    },
    onError: (error) => {
      toast.error(`同步失敗：${error.message}`);
      setIsSyncing(false);
    },
  });

  // 獲取啟用的類科列表
  const { data: categories } = trpc.knowledgeBase.getActiveCategories.useQuery();

  // OAuth 回調 mutation
  const handleCallbackMutation = trpc.googleDrive.handleCallback.useMutation({
    onSuccess: (result) => {
      setAccessToken(result.accessToken);
      setRefreshToken(result.refreshToken);
      toast.success("成功連接 Google Drive！");
      
      // 清除 URL 參數
      window.history.replaceState({}, document.title, window.location.pathname);
    },
    onError: (error) => {
      toast.error(`連接失敗：${error.message}`);
    },
  });

  // 處理 OAuth 回調（從 URL 取得 code）
  const handleOAuthCallback = () => {
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get('code');
    
    if (code) {
      handleCallbackMutation.mutate({ code });
    }
  };

  // 連接 Google Drive
  const handleConnect = () => {
    if (authUrlData?.url) {
      window.location.href = authUrlData.url;
    }
  };

  // 選擇資料夾
  const handleSelectFolder = (folderId: string, folderName: string) => {
    setSelectedFolderId(folderId);
    setSelectedFolderName(folderName);
    setIsFolderDialogOpen(false);
    toast.success(`已選擇資料夾：${folderName}`);
  };

  // 立即執行同步
  const handleSyncNow = () => {
    if (!selectedFolderId) {
      toast.error("請先選擇資料夾");
      return;
    }

    setIsSyncing(true);
    setSyncResults([]);
    syncNowMutation.mutate({
      accessToken,
      folderId: selectedFolderId,
      category: selectedCategory,
    });
  };

  // 頁面載入時檢查 OAuth 回調
  useState(() => {
    handleOAuthCallback();
  });

  return (
    <>
      <AdminNavbar />
      <div className="container mx-auto py-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-3xl font-bold">Google Drive 自動同步</h1>
            <p className="text-muted-foreground mt-1">
              連接 Google Drive，自動下載並處理 PDF 考題
            </p>
          </div>
        </div>

        {/* 連接狀態 */}
        <Card className="p-6 mb-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Cloud className={`w-8 h-8 ${accessToken ? 'text-green-500' : 'text-gray-400'}`} />
              <div>
                <h3 className="font-semibold">
                  {accessToken ? '已連接 Google Drive' : '未連接 Google Drive'}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {accessToken
                    ? '您可以選擇資料夾並開始同步'
                    : '點擊下方按鈕連接您的 Google Drive'}
                </p>
              </div>
            </div>
            {!accessToken && (
              <Button onClick={handleConnect}>
                <Cloud className="w-4 h-4 mr-2" />
                連接 Google Drive
              </Button>
            )}
          </div>
        </Card>

        {/* 資料夾選擇 */}
        {accessToken && (
          <Card className="p-6 mb-6">
            <div className="space-y-4">
              <div>
                <h3 className="font-semibold mb-2">選擇同步資料夾</h3>
                <div className="flex gap-3">
                  <Button
                    variant="outline"
                    onClick={() => setIsFolderDialogOpen(true)}
                    className="flex-1"
                  >
                    <FolderOpen className="w-4 h-4 mr-2" />
                    {selectedFolderName || '選擇資料夾'}
                  </Button>
                </div>
              </div>

              {selectedFolderId && (
                <>
                  <div>
                    <Label htmlFor="category">目標分類</Label>
                    <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                      <SelectTrigger>
                        <SelectValue placeholder="選擇分類" />
                      </SelectTrigger>
                      <SelectContent>
                        {categories?.map((cat) => (
                          <SelectItem key={cat.name} value={cat.name}>
                            {cat.displayName}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <h4 className="font-medium mb-2">
                      資料夾中的 PDF 檔案：{filesData?.files.length || 0} 個
                    </h4>
                    {filesData && filesData.files.length > 0 && (
                      <div className="max-h-48 overflow-y-auto border rounded-md p-3 space-y-2">
                        {filesData.files.map((file: any) => (
                          <div key={file.id} className="flex items-center gap-2 text-sm">
                            <FileText className="w-4 h-4 text-blue-500" />
                            <span>{file.name}</span>
                            <span className="text-muted-foreground text-xs ml-auto">
                              {(parseInt(file.size) / 1024 / 1024).toFixed(2)} MB
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <Button
                    onClick={handleSyncNow}
                    disabled={isSyncing || !filesData?.files.length}
                    className="w-full"
                  >
                    {isSyncing ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        同步中...
                      </>
                    ) : (
                      <>
                        <Cloud className="w-4 h-4 mr-2" />
                        立即執行同步
                      </>
                    )}
                  </Button>
                </>
              )}
            </div>
          </Card>
        )}

        {/* 同步結果 */}
        {syncResults.length > 0 && (
          <Card className="p-6">
            <h3 className="font-semibold mb-4">同步結果</h3>
            <div className="space-y-2">
              {syncResults.map((result, index) => (
                <div key={index} className="flex items-center gap-2 text-sm">
                  {result.status === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-green-500" />
                  ) : (
                    <XCircle className="w-4 h-4 text-red-500" />
                  )}
                  <span className={result.status === 'success' ? 'text-green-600' : 'text-red-600'}>
                    {result.fileName}
                  </span>
                  {result.error && (
                    <span className="text-xs text-red-500 ml-auto">({result.error})</span>
                  )}
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* 資料夾選擇對話框 */}
        <Dialog open={isFolderDialogOpen} onOpenChange={setIsFolderDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>選擇 Google Drive 資料夾</DialogTitle>
              <DialogDescription>
                選擇包含 PDF 考題的資料夾
              </DialogDescription>
            </DialogHeader>
            <div className="max-h-96 overflow-y-auto space-y-2">
              {foldersData?.folders.map((folder: any) => (
                <Button
                  key={folder.id}
                  variant="outline"
                  className="w-full justify-start"
                  onClick={() => handleSelectFolder(folder.id, folder.name)}
                >
                  <FolderOpen className="w-4 h-4 mr-2" />
                  {folder.name}
                </Button>
              ))}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsFolderDialogOpen(false)}>
                取消
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </>
  );
}
