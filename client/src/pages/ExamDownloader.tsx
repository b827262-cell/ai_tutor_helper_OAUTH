import { useState } from 'react';
import { trpc } from '@/lib/trpc';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Loader2, Download, CheckCircle, XCircle, Clock, Trash2, RefreshCw, ChevronDown, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';

export default function ExamDownloader() {
  const [selectedYear, setSelectedYear] = useState<number>(2025);
  const [selectedExamCode, setSelectedExamCode] = useState<string>('');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [autoUpload, setAutoUpload] = useState(true);
  const [downloadDialogOpen, setDownloadDialogOpen] = useState(false);
  const [selectedExam, setSelectedExam] = useState<any>(null);
  const [expandedExams, setExpandedExams] = useState<Set<string>>(new Set());

  // 獲取可下載的考試列表
  const { data: examData, isLoading: isLoadingExams, refetch: refetchExams } = trpc.examDownloader.listAvailableExams.useQuery({
    year: selectedYear,
  });

  // 獲取下載任務列表
  const { data: downloadTasks, refetch: refetchTasks } = trpc.examDownloader.listDownloadTasks.useQuery(undefined, {
    refetchInterval: 3000, // 每3秒刷新一次
  });

  // 觸發下載
  const startDownloadMutation = trpc.examDownloader.startDownload.useMutation({
    onSuccess: (data) => {
      toast.success('下載任務已啟動', {
        description: `任務 ID: ${data.taskId}`,
      });
      setDownloadDialogOpen(false);
      setSelectedCategories([]);
      refetchTasks();
    },
    onError: (error) => {
      toast.error('啟動下載失敗', {
        description: error.message,
      });
    },
  });

  // 刪除任務
  const deleteTaskMutation = trpc.examDownloader.deleteDownloadTask.useMutation({
    onSuccess: () => {
      toast.success('任務已刪除');
      refetchTasks();
    },
    onError: (error) => {
      toast.error('刪除任務失敗', {
        description: error.message,
      });
    },
  });

  const toggleExamExpanded = (examCode: string) => {
    const newExpanded = new Set(expandedExams);
    if (newExpanded.has(examCode)) {
      newExpanded.delete(examCode);
    } else {
      newExpanded.add(examCode);
    }
    setExpandedExams(newExpanded);
  };

  const handleDownloadClick = (exam: any) => {
    setSelectedExam(exam);
    setSelectedExamCode(exam.exam_code);
    setSelectedCategories([]);
    setDownloadDialogOpen(true);
  };

  const handleCategoryToggle = (categoryCode: string) => {
    setSelectedCategories(prev => {
      if (prev.includes(categoryCode)) {
        return prev.filter(c => c !== categoryCode);
      } else {
        return [...prev, categoryCode];
      }
    });
  };

  const getTotalSubjects = () => {
    if (!selectedExam) return 0;
    return selectedCategories.reduce((total, catCode) => {
      const category = selectedExam.categories.find((c: any) => c.category_code === catCode);
      return total + (category?.subjects.length || 0);
    }, 0);
  };

  const handleConfirmDownload = () => {
    if (!selectedExamCode) {
      toast.error('請選擇考試');
      return;
    }

    if (selectedCategories.length === 0) {
      toast.error('請至少選擇一個類科');
      return;
    }

    const totalSubjects = getTotalSubjects();
    if (totalSubjects > 8) {
      toast.error('選擇的科目總數超過 8 個', {
        description: `目前選擇了 ${totalSubjects} 個科目，考選部限制最多 8 個科目`,
      });
      return;
    }

    startDownloadMutation.mutate({
      year: selectedYear,
      examCode: selectedExamCode,
      categories: selectedCategories,
      autoUpload,
    });
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'pending':
        return <Badge variant="secondary"><Clock className="w-3 h-3 mr-1" />等待中</Badge>;
      case 'running':
        return <Badge variant="default"><Loader2 className="w-3 h-3 mr-1 animate-spin" />下載中</Badge>;
      case 'completed':
        return <Badge variant="default" className="bg-green-500"><CheckCircle className="w-3 h-3 mr-1" />已完成</Badge>;
      case 'failed':
        return <Badge variant="destructive"><XCircle className="w-3 h-3 mr-1" />失敗</Badge>;
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  const formatDuration = (startTime: number, endTime?: number) => {
    const duration = (endTime || Date.now()) - startTime;
    const seconds = Math.floor(duration / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);

    if (hours > 0) {
      return `${hours}小時${minutes % 60}分鐘`;
    } else if (minutes > 0) {
      return `${minutes}分鐘${seconds % 60}秒`;
    } else {
      return `${seconds}秒`;
    }
  };

  return (
    <div className="container mx-auto py-6">
      <div className="mb-6">
        <h1 className="text-3xl font-bold mb-2">考古題下載管理</h1>
        <p className="text-muted-foreground">
          自動從考選部網站下載歷年考古題 PDF，並可選擇自動上傳到知識庫
        </p>
      </div>

      {/* 年度選擇器 */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>選擇年度</CardTitle>
          <CardDescription>選擇要下載的考試年度</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-4">
            <Select value={selectedYear.toString()} onValueChange={(value) => setSelectedYear(parseInt(value))}>
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder="選擇年度" />
              </SelectTrigger>
              <SelectContent>
                {[2025, 2024, 2023, 2022, 2021, 2020].map((year) => (
                  <SelectItem key={year} value={year.toString()}>
                    {year} 年（民國 {year - 1911} 年）
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={() => refetchExams()} variant="outline" size="sm">
              <RefreshCw className="w-4 h-4 mr-2" />
              重新載入
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* 考試列表 */}
      <Card className="mb-6">
        <CardHeader>
          <CardTitle>可下載的考試</CardTitle>
          <CardDescription>
            {examData && examData.length > 0 && examData[0].exams.length > 0
              ? `共 ${examData[0].exams.length} 個考試`
              : '暫無可下載的考試'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoadingExams ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
            </div>
          ) : examData && examData.length > 0 && examData[0].exams.length > 0 ? (
            <div className="space-y-4">
              {examData[0].exams.map((exam: any) => {
                const isExpanded = expandedExams.has(exam.exam_code);
                return (
                  <Card key={exam.exam_code}>
                    <CardHeader>
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-6 w-6 p-0"
                              onClick={() => toggleExamExpanded(exam.exam_code)}
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                            </Button>
                            <CardTitle className="text-lg">{exam.exam_name}</CardTitle>
                          </div>
                          <CardDescription className="ml-8">
                            考試代碼: {exam.exam_code} | {exam.categories.length} 個類科
                          </CardDescription>
                        </div>
                        <Button onClick={() => handleDownloadClick(exam)} size="sm">
                          <Download className="w-4 h-4 mr-2" />
                          下載
                        </Button>
                      </div>
                    </CardHeader>
                    {isExpanded && (
                      <CardContent>
                        <div className="ml-8 space-y-2">
                          {exam.categories.map((cat: any, idx: number) => (
                            <div key={cat.category_code} className="text-sm">
                              <span className="font-medium">{cat.category_name}</span>
                              <span className="text-muted-foreground ml-2">
                                （{cat.subjects.length} 科）
                              </span>
                            </div>
                          ))}
                        </div>
                      </CardContent>
                    )}
                  </Card>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              <p>暫無可下載的考試</p>
              <p className="text-sm mt-2">請選擇其他年度或稍後再試</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 下載任務列表 */}
      <Card>
        <CardHeader>
          <CardTitle>下載任務</CardTitle>
          <CardDescription>
            {downloadTasks && downloadTasks.length > 0
              ? `共 ${downloadTasks.length} 個任務`
              : '暫無下載任務'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {downloadTasks && downloadTasks.length > 0 ? (
            <div className="space-y-4">
              {downloadTasks.map((task) => (
                <Card key={task.id}>
                  <CardContent className="pt-6">
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          <h4 className="font-semibold">
                            {task.year} 年 - {task.examCode}
                          </h4>
                          {getStatusBadge(task.status)}
                        </div>
                        <div className="text-sm text-muted-foreground space-y-1">
                          <p>任務 ID: {task.id}</p>
                          <p>
                            已下載: {task.downloadedFiles} / {task.totalFiles} 個文件
                            {task.failedFiles > 0 && ` | 失敗: ${task.failedFiles}`}
                          </p>
                          <p>
                            用時: {formatDuration(task.startTime, task.endTime)}
                          </p>
                          {task.error && (
                            <p className="text-destructive">錯誤: {task.error}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {(task.status === 'completed' || task.status === 'failed') && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => deleteTaskMutation.mutate({ taskId: task.id })}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                    {task.status === 'running' && (
                      <Progress value={task.progress} className="h-2" />
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              <p>暫無下載任務</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 下載確認對話框 */}
      <Dialog open={downloadDialogOpen} onOpenChange={setDownloadDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>選擇要下載的類科</DialogTitle>
            <DialogDescription>
              請選擇要下載的類科（考選部限制最多 8 個科目）
            </DialogDescription>
          </DialogHeader>
          {selectedExam && (
            <div className="space-y-4">
              <div>
                <h4 className="font-semibold mb-2">{selectedExam.exam_name}</h4>
                <div className="text-sm text-muted-foreground space-y-1">
                  <p>考試代碼: {selectedExam.exam_code}</p>
                  <p>類科數量: {selectedExam.categories.length}</p>
                  <p className="font-medium">
                    已選擇: {selectedCategories.length} 個類科，共 {getTotalSubjects()} 個科目
                    {getTotalSubjects() > 8 && (
                      <span className="text-destructive ml-2">（超過 8 個科目限制）</span>
                    )}
                  </p>
                </div>
              </div>
              
              <div className="border rounded-lg p-4 space-y-3 max-h-[400px] overflow-y-auto">
                {selectedExam.categories.map((category: any) => (
                  <div key={category.category_code} className="flex items-start space-x-3 p-2 hover:bg-accent rounded-md">
                    <Checkbox
                      id={category.category_code}
                      checked={selectedCategories.includes(category.category_code)}
                      onCheckedChange={() => handleCategoryToggle(category.category_code)}
                    />
                    <div className="flex-1">
                      <Label htmlFor={category.category_code} className="cursor-pointer font-medium">
                        {category.category_name}
                      </Label>
                      <p className="text-sm text-muted-foreground">
                        {category.subjects.length} 個科目：
                        {category.subjects.slice(0, 3).map((s: any) => s.subject_name).join('、')}
                        {category.subjects.length > 3 && '...'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center space-x-2">
                <Checkbox
                  id="autoUpload"
                  checked={autoUpload}
                  onCheckedChange={(checked) => setAutoUpload(checked as boolean)}
                />
                <Label htmlFor="autoUpload" className="text-sm font-normal cursor-pointer">
                  下載完成後自動上傳到知識庫
                </Label>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDownloadDialogOpen(false)}>
              取消
            </Button>
            <Button
              onClick={handleConfirmDownload}
              disabled={startDownloadMutation.isPending || selectedCategories.length === 0 || getTotalSubjects() > 8}
            >
              {startDownloadMutation.isPending && (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              )}
              確認下載（{getTotalSubjects()} 個科目）
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
