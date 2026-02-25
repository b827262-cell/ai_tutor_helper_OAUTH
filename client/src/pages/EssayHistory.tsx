import { useState, useEffect, useRef } from "react";
import { Chart, registerables } from "chart.js";

Chart.register(...registerables);
import { trpc } from "../lib/trpc";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { Calendar, Filter, X, Eye } from "lucide-react";
import { useLocation } from "wouter";

export default function EssayHistory() {
  const [, setLocation] = useLocation();
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // 篩選狀態
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [minScore, setMinScore] = useState<number | undefined>(undefined);
  const [maxScore, setMaxScore] = useState<number | undefined>(undefined);
  const [showFilters, setShowFilters] = useState(false);

  // 批次選擇狀態
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // 圖表 ref
  const chartRef = useRef<HTMLCanvasElement>(null);
  const chartInstance = useRef<Chart | null>(null);

  // 查詢作答歷史
  const { data, isLoading, refetch } = trpc.essayGrading.getSubmissionHistory.useQuery({
    page,
    pageSize,
    startDate: startDate || undefined,
    endDate: endDate || undefined,
    minScore,
    maxScore,
  });

  // 重置篩選
  const handleResetFilters = () => {
    setStartDate("");
    setEndDate("");
    setMinScore(undefined);
    setMaxScore(undefined);
    setPage(1);
    refetch();
  };

  // 應用篩選
  const handleApplyFilters = () => {
    setPage(1);
    refetch();
  };

  // 批次刪除 mutation
  const deleteSubmissionsMutation = trpc.essayGrading.deleteSubmissions.useMutation({
    onSuccess: () => {
      setSelectedIds([]);
      setShowDeleteConfirm(false);
      refetch();
    },
  });

  // 全選/取消全選
  const handleSelectAll = () => {
    if (selectedIds.length === data?.data.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(data?.data.map((s: any) => s.id) || []);
    }
  };

  // 切換單個選擇
  const handleToggleSelect = (id: number) => {
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((sid) => sid !== id));
    } else {
      setSelectedIds([...selectedIds, id]);
    }
  };

  // 批次刪除
  const handleBatchDelete = () => {
    if (selectedIds.length === 0) return;
    setShowDeleteConfirm(true);
  };

  // 確認刪除
  const handleConfirmDelete = () => {
    deleteSubmissionsMutation.mutate({ submissionIds: selectedIds });
  };

  // 查看詳情
  const handleViewDetail = (submissionId: number) => {
    setLocation(`/essay-history/${submissionId}`);
  };

  // 格式化日期
  const formatDate = (date: string | Date) => {
    const d = new Date(date);
    return d.toLocaleDateString("zh-TW", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  // 等級顏色
  const getGradeColor = (grade: string) => {
    switch (grade) {
      case "A":
        return "text-green-600 bg-green-100";
      case "B":
        return "text-blue-600 bg-blue-100";
      case "C":
        return "text-yellow-600 bg-yellow-100";
      case "D":
        return "text-orange-600 bg-orange-100";
      case "E":
        return "text-red-600 bg-red-100";
      default:
        return "text-gray-600 bg-gray-100";
    }
  };

  // 繪製分數趨勢圖表
  useEffect(() => {
    if (!data || !data.data || data.data.length === 0 || !chartRef.current) {
      return;
    }

    // 銷毀舊圖表
    if (chartInstance.current) {
      chartInstance.current.destroy();
    }

    // 取最近 10 筆記錄
    const recentData = data.data.slice(0, 10).reverse();
    const labels = recentData.map((item, index) => `第 ${index + 1} 次`);
    const scores = recentData.map((item) => item.totalScore || 0);

    // 創建新圖表
    const ctx = chartRef.current.getContext("2d");
    if (ctx) {
      chartInstance.current = new Chart(ctx, {
        type: "line",
        data: {
          labels,
          datasets: [
            {
              label: "分數",
              data: scores,
              borderColor: "rgb(59, 130, 246)",
              backgroundColor: "rgba(59, 130, 246, 0.1)",
              tension: 0.4,
              fill: true,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              display: false,
            },
            tooltip: {
              callbacks: {
                label: function (context) {
                  return `分數: ${context.parsed.y} 分`;
                },
              },
            },
          },
          scales: {
            y: {
              beginAtZero: true,
              max: 100,
              ticks: {
                stepSize: 20,
              },
            },
          },
        },
      });
    }

    // 清理函數
    return () => {
      if (chartInstance.current) {
        chartInstance.current.destroy();
      }
    };
  }, [data]);

  return (
    <div className="container mx-auto py-8">
      <div className="mb-6">
        <h1 className="text-3xl font-bold mb-2">我的作答記錄</h1>
        <p className="text-muted-foreground">
          查看您的申論題作答歷史和批改結果
        </p>
      </div>

      {/* 分數趨勢圖表 */}
      {data && data.data.length > 0 && (
        <Card className="p-6 mb-6">
          <h2 className="text-xl font-semibold mb-4">分數趨勢</h2>
          <div style={{ height: "300px" }}>
            <canvas ref={chartRef}></canvas>
          </div>
        </Card>
      )}

      {/* 篩選區域 */}
      <Card className="p-4 mb-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Filter className="w-5 h-5" />
            <span className="font-semibold">篩選條件</span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowFilters(!showFilters)}
          >
            {showFilters ? "隱藏" : "顯示"}
          </Button>
        </div>

        {showFilters && (
          <div className="space-y-4">
            {/* 日期範圍 */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="startDate">開始日期</Label>
                <Input
                  id="startDate"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="endDate">結束日期</Label>
                <Input
                  id="endDate"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="mt-1"
                />
              </div>
            </div>

            {/* 分數範圍 */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="minScore">最低分數</Label>
                <Input
                  id="minScore"
                  type="number"
                  min="0"
                  max="100"
                  value={minScore ?? ""}
                  onChange={(e) =>
                    setMinScore(e.target.value ? Number(e.target.value) : undefined)
                  }
                  placeholder="0"
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="maxScore">最高分數</Label>
                <Input
                  id="maxScore"
                  type="number"
                  min="0"
                  max="100"
                  value={maxScore ?? ""}
                  onChange={(e) =>
                    setMaxScore(e.target.value ? Number(e.target.value) : undefined)
                  }
                  placeholder="100"
                  className="mt-1"
                />
              </div>
            </div>

            {/* 操作按鈕 */}
            <div className="flex gap-2">
              <Button onClick={handleApplyFilters}>
                <Filter className="w-4 h-4 mr-2" />
                應用篩選
              </Button>
              <Button variant="outline" onClick={handleResetFilters}>
                <X className="w-4 h-4 mr-2" />
                重置
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* 批次操作工具欄 */}
      {data && data.data.length > 0 && (
        <div className="flex items-center justify-between mb-4 p-4 bg-muted/50 rounded-lg">
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={selectedIds.length === data.data.length && data.data.length > 0}
                onChange={handleSelectAll}
                className="w-4 h-4 rounded border-gray-300"
              />
              <span className="text-sm font-medium">
                {selectedIds.length === data.data.length && data.data.length > 0
                  ? "取消全選"
                  : "全選"}
              </span>
            </label>
            {selectedIds.length > 0 && (
              <span className="text-sm text-muted-foreground">
                已選擇 {selectedIds.length} 筆記錄
              </span>
            )}
          </div>
          <Button
            variant="destructive"
            size="sm"
            onClick={handleBatchDelete}
            disabled={selectedIds.length === 0}
          >
            刪除選中記錄
          </Button>
        </div>
      )}

      {/* 作答記錄列表 */}
      {isLoading ? (
        <div className="text-center py-12">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
          <p className="mt-4 text-muted-foreground">載入中...</p>
        </div>
      ) : data && data.data.length > 0 ? (
        <div className="space-y-4">
          {data.data.map((submission: any) => (
            <Card key={submission.id} className="p-4">
              <div className="flex items-start gap-4">
                <input
                  type="checkbox"
                  checked={selectedIds.includes(submission.id)}
                  onChange={() => handleToggleSelect(submission.id)}
                  className="w-4 h-4 mt-1 rounded border-gray-300 cursor-pointer"
                />
                <div className="flex items-start justify-between flex-1">
                  <div className="flex-1">
                    <h3 className="font-semibold text-lg mb-2 line-clamp-2">
                      {submission.question}
                    </h3>
                    <div className="flex items-center gap-4 text-sm text-muted-foreground">
                      <div className="flex items-center gap-1">
                        <Calendar className="w-4 h-4" />
                        <span>{formatDate(submission.submittedAt)}</span>
                      </div>
                      {submission.totalScore !== null && (
                        <>
                          <div className="flex items-center gap-2">
                            <span>總分：</span>
                            <span className="font-semibold text-lg text-foreground">
                              {submission.totalScore}
                            </span>
                          </div>
                          <div>
                            <span
                              className={`px-2 py-1 rounded-full text-sm font-semibold ${getGradeColor(
                                submission.grade || ""
                              )}`}
                            >
                              {submission.grade} - {
                                submission.grade === "A" ? "優秀" :
                                submission.grade === "B" ? "良好" :
                                submission.grade === "C" ? "及格" :
                                submission.grade === "D" ? "待加強" : "不及格"
                              }
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleViewDetail(submission.id)}
                    className="ml-4"
                  >
                    <Eye className="w-4 h-4 mr-2" />
                    查看詳情
                  </Button>
                </div>
              </div>
            </Card>
          ))}

          {/* 分頁 */}
          {data.pagination.total > pageSize && (
            <div className="flex items-center justify-center gap-2 mt-6">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                上一頁
              </Button>
              <span className="text-sm text-muted-foreground">
                第 {page} 頁 / 共 {Math.ceil(data.pagination.total / pageSize)} 頁
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= Math.ceil(data.pagination.total / pageSize)}
                onClick={() => setPage(page + 1)}
              >
                下一頁
              </Button>
            </div>
          )}
        </div>
      ) : (
        <Card className="p-12 text-center">
          <p className="text-muted-foreground">尚無作答記錄</p>
          <Button
            variant="outline"
            className="mt-4"
            onClick={() => setLocation("/essay-practice")}
          >
            開始練習
          </Button>
        </Card>
      )}

      {/* 刪除確認對話框 */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <Card className="p-6 max-w-md w-full mx-4">
            <h3 className="text-lg font-semibold mb-4">確認刪除</h3>
            <p className="text-muted-foreground mb-6">
              您確定要刪除選中的 {selectedIds.length} 筆作答記錄嗎？此操作無法復原。
            </p>
            <div className="flex gap-2 justify-end">
              <Button
                variant="outline"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={deleteSubmissionsMutation.isPending}
              >
                取消
              </Button>
              <Button
                variant="destructive"
                onClick={handleConfirmDelete}
                disabled={deleteSubmissionsMutation.isPending}
              >
                {deleteSubmissionsMutation.isPending ? "刪除中..." : "確認刪除"}
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
