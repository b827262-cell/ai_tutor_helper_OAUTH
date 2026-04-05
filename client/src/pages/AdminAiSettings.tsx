import { useState, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Brain, Cpu, Globe, Save, RefreshCw, CheckCircle2, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export default function AdminAiSettings() {
  const utils = trpc.useUtils();

  // 讀取目前設定
  const { data: aiModelSetting, isLoading: loadingModel, refetch: refetchModel } = trpc.settings.get.useQuery({ key: "ai_model" });
  const { data: ollamaUrlSetting, isLoading: loadingUrl, refetch: refetchUrl } = trpc.settings.get.useQuery({ key: "ollama_url" });

  const [selectedModel, setSelectedModel] = useState<"gemma4" | "manus">("gemma4");
  const [ollamaUrl, setOllamaUrl] = useState("https://lillian-idealess-bewilderedly.ngrok-free.dev");
  const [testStatus, setTestStatus] = useState<"idle" | "testing" | "ok" | "fail">("idle");

  useEffect(() => {
    if (aiModelSetting) setSelectedModel(aiModelSetting as "gemma4" | "manus");
  }, [aiModelSetting]);

  useEffect(() => {
    if (ollamaUrlSetting) setOllamaUrl(ollamaUrlSetting);
  }, [ollamaUrlSetting]);

  const setMutation = trpc.settings.set.useMutation({
    onSuccess: () => {
      toast.success("設定已儲存");
      refetchModel();
      refetchUrl();
    },
    onError: (err) => toast.error(`儲存失敗：${err.message}`),
  });

  const handleSaveModel = () => {
    setMutation.mutate({ key: "ai_model", value: selectedModel, description: "AI 回答模型（gemma4 或 manus）" });
  };

  const handleSaveUrl = () => {
    setMutation.mutate({ key: "ollama_url", value: ollamaUrl, description: "Ollama ngrok 端點 URL" });
  };

  const handleTestConnection = async () => {
    setTestStatus("testing");
    try {
      const res = await fetch(`${ollamaUrl}/api/tags`, {
        headers: { "ngrok-skip-browser-warning": "true" },
      });
      if (res.ok) {
        const data = await res.json();
        const models = data.models?.map((m: any) => m.name).join("、") || "無模型";
        toast.success(`連線成功！可用模型：${models}`);
        setTestStatus("ok");
      } else {
        toast.error(`連線失敗：HTTP ${res.status}`);
        setTestStatus("fail");
      }
    } catch (e: any) {
      toast.error(`連線失敗：${e.message}`);
      setTestStatus("fail");
    }
  };

  const isLoading = loadingModel || loadingUrl;

  return (
    <div className="p-6 max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Brain className="w-6 h-6 text-primary" />
          AI 模型設定
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          控制 AI 助教使用的語言模型，以及本地 Ollama 端點設定
        </p>
      </div>

      {/* 模型切換 */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Cpu className="w-4 h-4" />
            回答模型選擇
          </CardTitle>
          <CardDescription>選擇 AI 助教回答學生問題時使用的模型</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isLoading ? (
            <div className="text-sm text-muted-foreground">讀取中...</div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                {/* Gemma4 選項 */}
                <button
                  onClick={() => setSelectedModel("gemma4")}
                  className={cn(
                    "flex flex-col items-start gap-1 p-4 rounded-xl border-2 transition-all text-left",
                    selectedModel === "gemma4"
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-muted-foreground"
                  )}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    <span className="text-lg">G4</span>
                    <span>Gemma4</span>
                    {selectedModel === "gemma4" && (
                      <Badge variant="default" className="text-xs ml-auto">使用中</Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">本地 Ollama 模型（gemma4:e4b）</p>
                  <p className="text-xs text-muted-foreground">免費、快速、隱私</p>
                </button>

                {/* Manus AI 選項 */}
                <button
                  onClick={() => setSelectedModel("manus")}
                  className={cn(
                    "flex flex-col items-start gap-1 p-4 rounded-xl border-2 transition-all text-left",
                    selectedModel === "manus"
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-muted-foreground"
                  )}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    <Brain className="w-4 h-4 text-primary" />
                    <span>Manus AI</span>
                    {selectedModel === "manus" && (
                      <Badge variant="default" className="text-xs ml-auto">使用中</Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">雲端 Manus 語言模型</p>
                  <p className="text-xs text-muted-foreground">功能完整、支援圖片問答</p>
                </button>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <div className="text-sm text-muted-foreground flex-1">
                  目前後台設定：
                  <span className="font-semibold text-foreground ml-1">
                    {aiModelSetting === "gemma4" ? "Gemma4（本地）" : aiModelSetting === "manus" ? "Manus AI（雲端）" : "未設定（預設 Gemma4）"}
                  </span>
                </div>
                <Button
                  size="sm"
                  onClick={handleSaveModel}
                  disabled={setMutation.isPending}
                  className="flex items-center gap-1"
                >
                  <Save className="w-3 h-3" />
                  儲存模型設定
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Separator />

      {/* Ollama URL 設定 */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Globe className="w-4 h-4" />
            Ollama 端點 URL（ngrok）
          </CardTitle>
          <CardDescription>
            設定本地 Ollama 服務的 ngrok 公開 URL，每次 ngrok 重啟後需更新
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="ollama-url">ngrok URL</Label>
            <div className="flex gap-2">
              <Input
                id="ollama-url"
                value={ollamaUrl}
                onChange={(e) => setOllamaUrl(e.target.value)}
                placeholder="https://xxxx-xxxx.ngrok-free.dev"
                className="font-mono text-sm"
              />
              <Button
                variant="outline"
                size="sm"
                onClick={handleTestConnection}
                disabled={testStatus === "testing"}
                className="flex items-center gap-1 whitespace-nowrap"
              >
                {testStatus === "testing" ? (
                  <RefreshCw className="w-3 h-3 animate-spin" />
                ) : testStatus === "ok" ? (
                  <CheckCircle2 className="w-3 h-3 text-green-500" />
                ) : testStatus === "fail" ? (
                  <AlertCircle className="w-3 h-3 text-red-500" />
                ) : (
                  <Globe className="w-3 h-3" />
                )}
                測試連線
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              目前儲存的 URL：<span className="font-mono">{ollamaUrlSetting || "（未設定，使用預設）"}</span>
            </p>
          </div>

          <Button
            size="sm"
            onClick={handleSaveUrl}
            disabled={setMutation.isPending}
            className="flex items-center gap-1"
          >
            <Save className="w-3 h-3" />
            儲存 URL
          </Button>
        </CardContent>
      </Card>

      {/* 說明 */}
      <Card className="bg-muted/40">
        <CardContent className="pt-4 text-sm text-muted-foreground space-y-1">
          <p className="font-medium text-foreground">使用說明</p>
          <p>1. 選擇模型後點「儲存模型設定」，立即生效（不需重啟）</p>
          <p>2. 每次 ngrok 重啟後，請更新 URL 並點「儲存 URL」</p>
          <p>3. 可點「測試連線」確認 Ollama 服務是否正常運作</p>
          <p>4. 切換為 Manus AI 時，Ollama URL 設定不影響運作</p>
        </CardContent>
      </Card>
    </div>
  );
}
