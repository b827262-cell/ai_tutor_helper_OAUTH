import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Copy, RefreshCw, Loader2, Upload, Clock, TestTube } from "lucide-react";

export function CloudKnowledgeBaseConfig() {
  const [isGenerating, setIsGenerating] = useState(false);
  const [isTesting, setIsTesting] = useState(false);

  // 獲取當前配置
  const { data: configData, refetch } = trpc.cloudKnowledgeBase.getConfig.useQuery();
  const config = configData?.config;

  // 獲取上傳歷史
  const { data: historyData, isLoading: isLoadingHistory } = trpc.cloudKnowledgeBase.getUploadHistory.useQuery({
    limit: 10,
    offset: 0,
  });

  // 生成 API 金鑰 mutation
  const generateApiKeyMutation = trpc.cloudKnowledgeBase.generateApiKey.useMutation({
    onSuccess: (data) => {
      toast.success("API 金鑰已生成");
      refetch();
    },
    onError: (error) => {
      toast.error(`生成失敗：${error.message}`);
    },
  });

  const handleGenerateApiKey = async () => {
    if (config) {
      const confirmed = window.confirm("重新生成將使舊金鑰失效，確定要繼續嗎？");
      if (!confirmed) return;
    }

    setIsGenerating(true);
    try {
      await generateApiKeyMutation.mutateAsync();
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label}已複製到剪貼簿`);
  };

  const handleTestVectorSearch = async () => {
    if (!config) {
      toast.error("請先生成 API 金鑰");
      return;
    }

    setIsTesting(true);
    try {
      // 使用 tRPC 調用後端 API 上傳測試數據
      const testData = {
        apiKey: config.apiKey,
        documentId: "test-doc-" + Date.now(),
        documentTitle: "民法總則測試講義",
        documentSource: "測試來源",
        embeddingModel: "text-embedding-3-small",
        chunks: [
          {
            text: "民法的無效是指法律行為自始、確定、當然不發生效力。無效的法律行為，任何人都可以主張其無效，不受時間限制。常見的無效原因包括：違反強制規定、違反公序良俗、標的不能等。",
            embedding: [], // 將由後端生成
            index: 0,
            metadata: { page: 1, chapter: "第一章 法律行為" }
          },
          {
            text: "民法的撤銷是指法律行為因意思表示有瑕疵，得由當事人撤銷。撤銷權的行使有除斥期間的限制，通常為一年。常見的撤銷原因包括：錯誤、詐欺、脅迫等。撤銷後，法律行為溯及既往失效。",
            embedding: [],
            index: 1,
            metadata: { page: 2, chapter: "第一章 法律行為" }
          },
          {
            text: "民法第88條規定：「意思表示之內容有錯誤，或表意人若知其事情即不為意思表示者，表意人得將其意思表示撤銷之。但以其錯誤或不知事情，非由表意人自己之過失者為限。」",
            embedding: [],
            index: 2,
            metadata: { page: 3, chapter: "第一章 法律行為", article: "第88條" }
          }
        ]
      };

      // 調用後端 API 上傳數據
      const response = await fetch(`${window.location.origin}/api/trpc/cloudKnowledgeBase.uploadChunks`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(testData)
      });

      if (response.ok) {
        toast.success("測試數據上傳成功！");
        toast.info("請前往 AI 對話頁面，提問：「什麼是民法的無效和撤銷？有什麼差別？」");
        refetch(); // 重新獲取配置和統計
      } else {
        const error = await response.json();
        toast.error(`上傳失敗：${error.message || '未知錯誤'}`);
      }
    } catch (error: any) {
      toast.error(`測試失敗：${error.message}`);
    } finally {
      setIsTesting(false);
    }
  };

  // 獲取 API 端點 URL
  const apiEndpoint = `${window.location.origin}/api/trpc/cloudKnowledgeBase.uploadChunks`;

  return (
    <div className="space-y-6">
      {/* API 金鑰設定 */}
      <Card>
        <CardHeader>
          <CardTitle>API 金鑰設定</CardTitle>
          <CardDescription>
            生成 API 金鑰，用於從本地端上傳知識庫數據到雲端
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {config ? (
            <>
              {/* API 端點 */}
              <div className="space-y-2">
                <Label>API 端點</Label>
                <div className="flex gap-2">
                  <Input
                    value={apiEndpoint}
                    readOnly
                    className="font-mono text-sm"
                  />
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => handleCopyToClipboard(apiEndpoint, "API 端點")}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {/* API 金鑰 */}
              <div className="space-y-2">
                <Label>API 金鑰</Label>
                <div className="flex gap-2">
                  <Input
                    value={config.apiKey}
                    readOnly
                    type="password"
                    className="font-mono text-sm"
                  />
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={() => handleCopyToClipboard(config.apiKey, "API 金鑰")}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {/* 統計資訊 */}
              <div className="grid grid-cols-2 gap-4 p-4 bg-muted rounded-lg">
                <div>
                  <p className="text-sm text-muted-foreground">總上傳次數</p>
                  <p className="text-2xl font-bold">{config.totalUploads}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">總 Chunks 數量</p>
                  <p className="text-2xl font-bold">{config.totalChunks}</p>
                </div>
              </div>

              {/* 重新生成按鈕 */}
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  onClick={handleGenerateApiKey}
                  disabled={isGenerating}
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      生成中...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="mr-2 h-4 w-4" />
                      重新生成金鑰
                    </>
                  )}
                </Button>
                <Button
                  onClick={handleTestVectorSearch}
                  disabled={isTesting}
                >
                  {isTesting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      測試中...
                    </>
                  ) : (
                    <>
                      <TestTube className="mr-2 h-4 w-4" />
                      測試向量搜索
                    </>
                  )}
                </Button>
              </div>
            </>
          ) : (
            <div className="text-center py-8">
              <p className="text-muted-foreground mb-4">尚未生成 API 金鑰</p>
              <Button
                onClick={handleGenerateApiKey}
                disabled={isGenerating}
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    生成中...
                  </>
                ) : (
                  <>
                    <RefreshCw className="mr-2 h-4 w-4" />
                    生成 API 金鑰
                  </>
                )}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 上傳歷史 */}
      <Card>
        <CardHeader>
          <CardTitle>上傳歷史</CardTitle>
          <CardDescription>
            查看最近的知識庫上傳記錄
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoadingHistory ? (
            <div className="text-center py-8">
              <Loader2 className="h-8 w-8 animate-spin mx-auto text-muted-foreground" />
            </div>
          ) : historyData?.history && historyData.history.length > 0 ? (
            <div className="space-y-3">
              {historyData.history.map((record) => (
                <div
                  key={record.id}
                  className="flex items-center justify-between p-4 border rounded-lg hover:bg-muted/50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className={`p-2 rounded-full ${
                      record.status === 'success' ? 'bg-green-100' :
                      record.status === 'partial' ? 'bg-yellow-100' :
                      'bg-red-100'
                    }`}>
                      <Upload className={`h-4 w-4 ${
                        record.status === 'success' ? 'text-green-600' :
                        record.status === 'partial' ? 'text-yellow-600' :
                        'text-red-600'
                      }`} />
                    </div>
                    <div>
                      <p className="font-medium">
                        {record.documentTitle || record.documentId || "未命名文檔"}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {record.chunksCount} chunks
                        {record.totalSize && ` · ${(record.totalSize / 1024).toFixed(2)} KB`}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm text-muted-foreground flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {new Date(record.createdAt).toLocaleString('zh-TW')}
                    </p>
                    {record.status !== 'success' && record.errorMessage && (
                      <p className="text-xs text-red-600 mt-1">{record.errorMessage}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              尚無上傳記錄
            </div>
          )}
        </CardContent>
      </Card>

      {/* 使用說明 */}
      <Card>
        <CardHeader>
          <CardTitle>使用說明</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div>
            <p className="font-medium mb-1">1. 本地端準備數據</p>
            <p className="text-muted-foreground">
              使用工具將文檔分塊（chunks）並生成向量嵌入（embeddings），輸出為 JSON 格式
            </p>
          </div>
          <div>
            <p className="font-medium mb-1">2. 上傳到雲端</p>
            <p className="text-muted-foreground">
              使用上方的 API 端點和金鑰，透過 HTTP POST 請求上傳 JSON 檔案
            </p>
          </div>
          <div>
            <p className="font-medium mb-1">3. AI 對話使用</p>
            <p className="text-muted-foreground">
              系統會自動使用向量搜索找到相關 chunks，作為 AI 回答的上下文（RAG）
            </p>
          </div>
          
          <div className="mt-4 p-4 bg-muted rounded-lg">
            <p className="font-medium mb-2">JSON 格式範例：</p>
            <pre className="text-xs bg-background p-3 rounded border overflow-x-auto">
{`{
  "apiKey": "your-api-key-here",
  "documentId": "doc-001",
  "documentTitle": "民法總則講義",
  "documentType": "lecture_notes",
  "embeddingModel": "text-embedding-3-small",
  "chunks": [
    {
      "text": "第一章 緒論...",
      "embedding": [0.1, 0.2, 0.3, ...],
      "index": 0,
      "metadata": {
        "page": 1,
        "chapter": "第一章"
      }
    }
  ]
}`}
            </pre>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
