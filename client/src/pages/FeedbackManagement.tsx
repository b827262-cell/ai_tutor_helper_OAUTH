import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Download, Trash2, Eye } from "lucide-react";

export function FeedbackManagement() {
  const [statusFilter, setStatusFilter] = useState<any>(undefined);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  const { data: feedbackList, refetch } = trpc.feedback.list.useQuery({
    status: statusFilter,
  });

  const { data: stats } = trpc.feedback.stats.useQuery();

  const updateStatusMutation = trpc.feedback.updateStatus.useMutation({
    onSuccess: () => {
      toast.success("狀態已更新");
      refetch();
    },
  });

  const batchDeleteMutation = trpc.feedback.batchDelete.useMutation({
    onSuccess: (data: any) => {
      toast.success(`已刪除 ${data.count} 筆回饋`);
      setSelectedIds(new Set());
      refetch();
    },
  });

  const exportMarkdownQuery = trpc.feedback.exportMarkdown.useQuery(
    { ids: Array.from(selectedIds) },
    { enabled: false }
  );

  const handleExportMarkdown = async () => {
    if (selectedIds.size === 0) {
      toast.error("請選擇要匯出的回饋");
      return;
    }
    const result = await exportMarkdownQuery.refetch();
    if (result.data) {
      const blob = new Blob([result.data.markdown], { type: "text/markdown" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = result.data.filename;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("已匯出");
    }
  };

  const typeLabels: any = {
    bug: "Bug",
    feature_request: "功能建議",
    ui_ux: "UI/UX",
    other: "其他",
  };

  return (
    <div className="container py-8">
      <h1 className="text-3xl font-bold mb-6">問題意見回饋管理</h1>

      {stats && (
        <div className="grid grid-cols-5 gap-4 mb-6">
          <Card><CardContent className="pt-6"><div className="text-sm text-muted-foreground">總計</div><div className="text-2xl font-bold">{stats.total}</div></CardContent></Card>
          <Card><CardContent className="pt-6"><div className="text-sm text-muted-foreground">待處理</div><div className="text-2xl font-bold text-yellow-600">{stats.pending}</div></CardContent></Card>
          <Card><CardContent className="pt-6"><div className="text-sm text-muted-foreground">處理中</div><div className="text-2xl font-bold text-blue-600">{stats.inProgress}</div></CardContent></Card>
          <Card><CardContent className="pt-6"><div className="text-sm text-muted-foreground">已完成</div><div className="text-2xl font-bold text-green-600">{stats.completed}</div></CardContent></Card>
          <Card><CardContent className="pt-6"><div className="text-sm text-muted-foreground">已忽略</div><div className="text-2xl font-bold text-gray-600">{stats.ignored}</div></CardContent></Card>
        </div>
      )}

      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="flex gap-4 items-center justify-between">
            <Select value={statusFilter || "all"} onValueChange={(v: any) => setStatusFilter(v === "all" ? undefined : v)}>
              <SelectTrigger className="w-[150px]"><SelectValue placeholder="篩選狀態" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部</SelectItem>
                <SelectItem value="pending">待處理</SelectItem>
                <SelectItem value="in_progress">處理中</SelectItem>
                <SelectItem value="completed">已完成</SelectItem>
                <SelectItem value="ignored">已忽略</SelectItem>
              </SelectContent>
            </Select>
            {selectedIds.size > 0 && (
              <div className="flex gap-2">
                <Button variant="outline" onClick={handleExportMarkdown}><Download className="w-4 h-4 mr-1" />匯出 ({selectedIds.size})</Button>
                <Button variant="destructive" onClick={() => batchDeleteMutation.mutate({ ids: Array.from(selectedIds) })}><Trash2 className="w-4 h-4 mr-1" />刪除</Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <table className="w-full">
            <thead className="bg-muted">
              <tr>
                <th className="p-4 text-left"><Checkbox checked={selectedIds.size === feedbackList?.length && feedbackList?.length > 0} onCheckedChange={() => {
                  if (selectedIds.size === feedbackList?.length) {
                    setSelectedIds(new Set());
                  } else {
                    setSelectedIds(new Set(feedbackList?.map((f: any) => f.id) || []));
                  }
                }} /></th>
                <th className="p-4 text-left">類型</th>
                <th className="p-4 text-left">標題</th>
                <th className="p-4 text-left">狀態</th>
                <th className="p-4 text-left">提交時間</th>
              </tr>
            </thead>
            <tbody>
              {feedbackList?.map((f: any) => (
                <tr key={f.id} className="border-t">
                  <td className="p-4"><Checkbox checked={selectedIds.has(f.id)} onCheckedChange={() => {
                    const newSet = new Set(selectedIds);
                    if (newSet.has(f.id)) newSet.delete(f.id); else newSet.add(f.id);
                    setSelectedIds(newSet);
                  }} /></td>
                  <td className="p-4"><Badge variant="outline">{typeLabels[f.type]}</Badge></td>
                  <td className="p-4">{f.title}</td>
                  <td className="p-4">
                    <Select value={f.status} onValueChange={(v: any) => updateStatusMutation.mutate({ id: f.id, status: v })}>
                      <SelectTrigger className="w-[120px]"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pending">待處理</SelectItem>
                        <SelectItem value="in_progress">處理中</SelectItem>
                        <SelectItem value="completed">已完成</SelectItem>
                        <SelectItem value="ignored">已忽略</SelectItem>
                      </SelectContent>
                    </Select>
                  </td>
                  <td className="p-4 text-sm">{new Date(f.createdAt).toLocaleString("zh-TW")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {feedbackList?.length === 0 && <div className="py-12 text-center text-muted-foreground">尚無回饋資料</div>}
        </CardContent>
      </Card>
    </div>
  );
}
