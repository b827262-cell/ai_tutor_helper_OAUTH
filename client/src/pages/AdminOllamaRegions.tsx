import { useState, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Plus, Trash2, Edit2, MapPin, Network, TestTube, ChevronDown, ChevronRight, RefreshCw, Loader2, CheckCircle2, AlertCircle } from "lucide-react";

export default function AdminOllamaRegions() {
  const utils = trpc.useUtils();
  const { data: regions = [], isLoading } = trpc.ollamaRegion.listRegions.useQuery();
  const { data: myIpInfo } = trpc.ollamaRegion.testMyIp.useQuery();

  // 展開/收合狀態
  const [expandedRegions, setExpandedRegions] = useState<Set<number>>(new Set());

  // 新增/編輯區域 Dialog
  const [regionDialog, setRegionDialog] = useState<{ open: boolean; mode: "create" | "edit"; data?: any }>({ open: false, mode: "create" });
  const [regionForm, setRegionForm] = useState({ regionName: "", ollamaEndpoint: "", ollamaModel: "gemma4:e4b", description: "", isActive: true, sortOrder: 0 });

  // 模型偵測相關狀態
  const [detectedModels, setDetectedModels] = useState<Array<{ name: string; size?: number }>>([]);
  const [detectStatus, setDetectStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [detectError, setDetectError] = useState<string>("");

  // 新增 IP 規則 Dialog
  const [ipRuleDialog, setIpRuleDialog] = useState<{ open: boolean; regionId?: number; regionName?: string }>({ open: false });
  const [ipRuleForm, setIpRuleForm] = useState({ cidr: "", description: "", isActive: true });

  // 刪除確認
  const [deleteRegionId, setDeleteRegionId] = useState<number | null>(null);
  const [deleteIpRuleId, setDeleteIpRuleId] = useState<number | null>(null);

  const createRegion = trpc.ollamaRegion.createRegion.useMutation({
    onSuccess: () => { utils.ollamaRegion.listRegions.invalidate(); toast.success("區域建立成功"); setRegionDialog({ open: false, mode: "create" }); },
    onError: (e) => toast.error(`建立失敗：${e.message}`),
  });
  const updateRegion = trpc.ollamaRegion.updateRegion.useMutation({
    onSuccess: () => { utils.ollamaRegion.listRegions.invalidate(); toast.success("區域更新成功"); setRegionDialog({ open: false, mode: "create" }); },
    onError: (e) => toast.error(`更新失敗：${e.message}`),
  });
  const deleteRegion = trpc.ollamaRegion.deleteRegion.useMutation({
    onSuccess: () => { utils.ollamaRegion.listRegions.invalidate(); toast.success("區域已刪除"); setDeleteRegionId(null); },
    onError: (e) => toast.error(`刪除失敗：${e.message}`),
  });
  const createIpRule = trpc.ollamaRegion.createIpRule.useMutation({
    onSuccess: () => { utils.ollamaRegion.listRegions.invalidate(); toast.success("IP 規則新增成功"); setIpRuleDialog({ open: false }); },
    onError: (e) => toast.error(`新增失敗：${e.message}`),
  });
  const deleteIpRule = trpc.ollamaRegion.deleteIpRule.useMutation({
    onSuccess: () => { utils.ollamaRegion.listRegions.invalidate(); toast.success("IP 規則已刪除"); setDeleteIpRuleId(null); },
    onError: (e) => toast.error(`刪除失敗：${e.message}`),
  });
  const updateIpRule = trpc.ollamaRegion.updateIpRule.useMutation({
    onSuccess: () => { utils.ollamaRegion.listRegions.invalidate(); },
    onError: (e) => toast.error(`更新失敗：${e.message}`),
  });
  const detectModelsMutation = trpc.ollamaRegion.detectModels.useMutation({
    onSuccess: (data) => {
      setDetectedModels(data.models);
      setDetectStatus("success");
      if (data.models.length > 0 && !data.models.find(m => m.name === regionForm.ollamaModel)) {
        // 自動選第一個模型
        setRegionForm(f => ({ ...f, ollamaModel: data.models[0].name }));
      }
      toast.success(`偵測到 ${data.models.length} 個模型`);
    },
    onError: (e) => {
      setDetectStatus("error");
      setDetectError(e.message);
      toast.error(`偵測失敗：${e.message}`);
    },
  });

  // Dialog 開啟時重置偵測狀態
  useEffect(() => {
    if (!regionDialog.open) {
      setDetectedModels([]);
      setDetectStatus("idle");
      setDetectError("");
    }
  }, [regionDialog.open]);

  const handleDetectModels = () => {
    if (!regionForm.ollamaEndpoint) {
      toast.error("請先填寫 Ollama 端點 URL");
      return;
    }
    setDetectStatus("loading");
    setDetectedModels([]);
    detectModelsMutation.mutate({ ollamaEndpoint: regionForm.ollamaEndpoint });
  };

  const toggleExpand = (id: number) => {
    setExpandedRegions(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const openCreateRegion = () => {
    setRegionForm({ regionName: "", ollamaEndpoint: "", ollamaModel: "gemma4:e4b", description: "", isActive: true, sortOrder: 0 });
    setRegionDialog({ open: true, mode: "create" });
  };

  const openEditRegion = (r: any) => {
    setRegionForm({ regionName: r.regionName, ollamaEndpoint: r.ollamaEndpoint, ollamaModel: r.ollamaModel || "gemma4:e4b", description: r.description || "", isActive: !!r.isActive, sortOrder: r.sortOrder || 0 });
    setRegionDialog({ open: true, mode: "edit", data: r });
  };

  const handleSaveRegion = () => {
    if (!regionForm.regionName || !regionForm.ollamaEndpoint) { toast.error("請填寫區域名稱和 Ollama 端點"); return; }
    if (regionDialog.mode === "create") {
      createRegion.mutate(regionForm);
    } else {
      updateRegion.mutate({ id: regionDialog.data.id, ...regionForm });
    }
  };

  const handleSaveIpRule = () => {
    if (!ipRuleForm.cidr || !ipRuleDialog.regionId) { toast.error("請填寫 IP 範圍（CIDR）"); return; }
    createIpRule.mutate({ regionId: ipRuleDialog.regionId, ...ipRuleForm });
  };

  // 格式化模型大小
  const formatSize = (bytes?: number) => {
    if (!bytes) return "";
    const gb = bytes / 1024 / 1024 / 1024;
    return gb >= 1 ? ` (${gb.toFixed(1)}GB)` : ` (${(bytes / 1024 / 1024).toFixed(0)}MB)`;
  };

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Network className="w-6 h-6 text-blue-500" />
            Ollama 區域 IP 對應管理
          </h1>
          <p className="text-sm text-muted-foreground mt-1">根據使用者 IP 自動選擇對應的本地 Ollama 端點（免費），無匹配則使用雲端 Manus AI（扣點）</p>
        </div>
        <Button onClick={openCreateRegion} className="gap-2">
          <Plus className="w-4 h-4" /> 新增區域
        </Button>
      </div>

      {/* 目前 IP 偵測結果 */}
      <Card className="mb-6 border-blue-200 bg-blue-50/50">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <TestTube className="w-4 h-4 text-blue-500" />
            目前連線 IP 偵測結果
          </CardTitle>
        </CardHeader>
        <CardContent>
          {myIpInfo ? (
            <div className="flex items-center gap-3 flex-wrap">
              <span className="font-mono text-sm bg-white px-2 py-1 rounded border">{myIpInfo.clientIp}</span>
              {myIpInfo.matchedRegion ? (
                <Badge className="bg-green-100 text-green-700 border-green-200">
                  ✅ 匹配到：{myIpInfo.matchedRegion.regionName}（{myIpInfo.matchedRegion.ollamaEndpoint}）— 免費
                </Badge>
              ) : (
                <Badge variant="outline" className="text-orange-600 border-orange-300">
                  ⚠️ 無匹配區域 → 使用 Manus AI 雲端（扣點）
                </Badge>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">偵測中...</p>
          )}
        </CardContent>
      </Card>

      {/* 區域列表 */}
      {isLoading ? (
        <div className="text-center py-12 text-muted-foreground">載入中...</div>
      ) : regions.length === 0 ? (
        <Card className="text-center py-12">
          <CardContent>
            <MapPin className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">尚未設定任何 Ollama 區域</p>
            <p className="text-sm text-muted-foreground mt-1">點擊「新增區域」開始設定台北/台中/高雄等區域</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {regions.map((region: any) => (
            <Card key={region.id} className={region.isActive ? "" : "opacity-60"}>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 cursor-pointer" onClick={() => toggleExpand(region.id)}>
                    {expandedRegions.has(region.id) ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
                    <MapPin className="w-4 h-4 text-blue-500" />
                    <span className="font-semibold">{region.regionName}</span>
                    <Badge variant={region.isActive ? "default" : "secondary"} className="text-xs">
                      {region.isActive ? "啟用" : "停用"}
                    </Badge>
                    <span className="text-xs text-muted-foreground">{region.ipRules?.length || 0} 條 IP 規則</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="ghost" size="sm" onClick={() => openEditRegion(region)}><Edit2 className="w-4 h-4" /></Button>
                    <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-600" onClick={() => setDeleteRegionId(region.id)}><Trash2 className="w-4 h-4" /></Button>
                  </div>
                </div>
                <div className="ml-10 text-sm text-muted-foreground space-y-0.5">
                  <div>端點：<span className="font-mono text-xs bg-muted px-1 rounded">{region.ollamaEndpoint}</span></div>
                  <div>模型：<span className="font-mono text-xs bg-muted px-1 rounded">{region.ollamaModel}</span></div>
                  {region.description && <div>說明：{region.description}</div>}
                </div>
              </CardHeader>

              {expandedRegions.has(region.id) && (
                <CardContent className="pt-0">
                  <div className="ml-6 border-l-2 border-muted pl-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-medium text-muted-foreground">IP 範圍規則（CIDR）</span>
                      <Button variant="outline" size="sm" className="gap-1 h-7 text-xs" onClick={() => { setIpRuleForm({ cidr: "", description: "", isActive: true }); setIpRuleDialog({ open: true, regionId: region.id, regionName: region.regionName }); }}>
                        <Plus className="w-3 h-3" /> 新增 IP 規則
                      </Button>
                    </div>
                    {region.ipRules?.length === 0 ? (
                      <p className="text-sm text-muted-foreground py-2">尚未設定 IP 規則，此區域不會匹配任何使用者</p>
                    ) : (
                      <div className="space-y-1.5">
                        {region.ipRules?.map((rule: any) => (
                          <div key={rule.id} className="flex items-center justify-between bg-muted/50 rounded px-3 py-1.5">
                            <div className="flex items-center gap-2">
                              <Switch
                                checked={!!rule.isActive}
                                onCheckedChange={(v) => updateIpRule.mutate({ id: rule.id, isActive: v })}
                                className="scale-75"
                              />
                              <span className="font-mono text-sm">{rule.cidr}</span>
                              {rule.description && <span className="text-xs text-muted-foreground">— {rule.description}</span>}
                            </div>
                            <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-red-400 hover:text-red-600" onClick={() => setDeleteIpRuleId(rule.id)}>
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </CardContent>
              )}
            </Card>
          ))}
        </div>
      )}

      {/* 新增/編輯區域 Dialog */}
      <Dialog open={regionDialog.open} onOpenChange={(v) => setRegionDialog(d => ({ ...d, open: v }))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{regionDialog.mode === "create" ? "新增 Ollama 區域" : "編輯 Ollama 區域"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label>區域名稱 *</Label>
              <Input placeholder="例：台北、台中、高雄" value={regionForm.regionName} onChange={e => setRegionForm(f => ({ ...f, regionName: e.target.value }))} />
            </div>
            <div>
              <Label>Ollama 端點 URL *</Label>
              <Input
                placeholder="例：http://192.168.1.100:11434"
                value={regionForm.ollamaEndpoint}
                onChange={e => {
                  setRegionForm(f => ({ ...f, ollamaEndpoint: e.target.value }));
                  // 端點變更時重置偵測狀態
                  setDetectStatus("idle");
                  setDetectedModels([]);
                }}
              />
              <p className="text-xs text-muted-foreground mt-1">Ollama 伺服器的完整 URL（含 port）</p>
            </div>

            {/* 模型選擇區塊 */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <Label>Ollama 模型</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1"
                  onClick={handleDetectModels}
                  disabled={detectStatus === "loading" || !regionForm.ollamaEndpoint}
                >
                  {detectStatus === "loading" ? (
                    <><Loader2 className="w-3 h-3 animate-spin" /> 偵測中...</>
                  ) : (
                    <><RefreshCw className="w-3 h-3" /> 從端點偵測模型</>
                  )}
                </Button>
              </div>

              {/* 偵測成功：顯示下拉選單 */}
              {detectStatus === "success" && detectedModels.length > 0 ? (
                <div className="space-y-1">
                  <Select value={regionForm.ollamaModel} onValueChange={v => setRegionForm(f => ({ ...f, ollamaModel: v }))}>
                    <SelectTrigger>
                      <SelectValue placeholder="選擇模型" />
                    </SelectTrigger>
                    <SelectContent>
                      {detectedModels.map(m => (
                        <SelectItem key={m.name} value={m.name}>
                          {m.name}{formatSize(m.size)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-green-600 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    偵測到 {detectedModels.length} 個模型，已自動選擇第一個
                  </p>
                </div>
              ) : detectStatus === "success" && detectedModels.length === 0 ? (
                <div className="space-y-1">
                  <Input placeholder="例：gemma4:e4b" value={regionForm.ollamaModel} onChange={e => setRegionForm(f => ({ ...f, ollamaModel: e.target.value }))} />
                  <p className="text-xs text-orange-600 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" />
                    端點已連線但尚未下載任何模型，請手動輸入模型名稱
                  </p>
                </div>
              ) : detectStatus === "error" ? (
                <div className="space-y-1">
                  <Input placeholder="例：gemma4:e4b" value={regionForm.ollamaModel} onChange={e => setRegionForm(f => ({ ...f, ollamaModel: e.target.value }))} />
                  <p className="text-xs text-red-500 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" />
                    {detectError}，請手動輸入模型名稱
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  <Input placeholder="例：gemma4:e4b" value={regionForm.ollamaModel} onChange={e => setRegionForm(f => ({ ...f, ollamaModel: e.target.value }))} />
                  <p className="text-xs text-muted-foreground">點擊「從端點偵測模型」自動取得可用模型清單</p>
                </div>
              )}
            </div>

            <div>
              <Label>說明（選填）</Label>
              <Input placeholder="例：台北校區機房" value={regionForm.description} onChange={e => setRegionForm(f => ({ ...f, description: e.target.value }))} />
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={regionForm.isActive} onCheckedChange={v => setRegionForm(f => ({ ...f, isActive: v }))} />
              <Label>啟用此區域</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRegionDialog(d => ({ ...d, open: false }))}>取消</Button>
            <Button onClick={handleSaveRegion} disabled={createRegion.isPending || updateRegion.isPending}>
              {regionDialog.mode === "create" ? "建立區域" : "儲存變更"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 新增 IP 規則 Dialog */}
      <Dialog open={ipRuleDialog.open} onOpenChange={(v) => setIpRuleDialog(d => ({ ...d, open: v }))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>新增 IP 規則 — {ipRuleDialog.regionName}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label>IP 範圍（CIDR 格式）*</Label>
              <Input placeholder="例：192.168.1.0/24 或 140.112.0.0/16" value={ipRuleForm.cidr} onChange={e => setIpRuleForm(f => ({ ...f, cidr: e.target.value }))} />
              <p className="text-xs text-muted-foreground mt-1">
                單一 IP 請輸入 /32，例：192.168.1.1/32<br />
                整個子網段：192.168.1.0/24（256 個 IP）<br />
                整個 B 段：140.112.0.0/16（65536 個 IP）
              </p>
            </div>
            <div>
              <Label>說明（選填）</Label>
              <Input placeholder="例：台北校區學生宿舍" value={ipRuleForm.description} onChange={e => setIpRuleForm(f => ({ ...f, description: e.target.value }))} />
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={ipRuleForm.isActive} onCheckedChange={v => setIpRuleForm(f => ({ ...f, isActive: v }))} />
              <Label>啟用此規則</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIpRuleDialog(d => ({ ...d, open: false }))}>取消</Button>
            <Button onClick={handleSaveIpRule} disabled={createIpRule.isPending}>新增規則</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 刪除區域確認 */}
      <AlertDialog open={deleteRegionId !== null} onOpenChange={(v) => !v && setDeleteRegionId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>確認刪除區域？</AlertDialogTitle>
            <AlertDialogDescription>刪除後，此區域的所有 IP 規則也會一併刪除，且無法復原。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction className="bg-red-500 hover:bg-red-600" onClick={() => deleteRegionId && deleteRegion.mutate({ id: deleteRegionId })}>確認刪除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 刪除 IP 規則確認 */}
      <AlertDialog open={deleteIpRuleId !== null} onOpenChange={(v) => !v && setDeleteIpRuleId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>確認刪除 IP 規則？</AlertDialogTitle>
            <AlertDialogDescription>刪除後，此 IP 範圍的使用者將不再匹配到本地 Ollama。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction className="bg-red-500 hover:bg-red-600" onClick={() => deleteIpRuleId && deleteIpRule.mutate({ id: deleteIpRuleId })}>確認刪除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
