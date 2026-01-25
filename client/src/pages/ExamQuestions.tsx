import { useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { Upload, Search, Trash2, FileText, Download } from "lucide-react";

export default function ExamQuestions() {
  const { user } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState<string | undefined>();
  const [searchQuery, setSearchQuery] = useState("");
  const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);
  const [selectedPdfIds, setSelectedPdfIds] = useState<Set<number>>(new Set());

  // 查詢考題列表
  const { data: pdfs = [], refetch: refetchPdfs } = trpc.knowledgeBase.list.useQuery({
    type: "exam",
    category: selectedCategory,
  });

  // 過濾考題（搜索）
  const filteredPdfs = searchQuery
    ? pdfs.filter((pdf) =>
        pdf.title.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : pdfs;

  // 上傳對話框組件
  const UploadDialog = () => {
    const [files, setFiles] = useState<File[]>([]);
    const [category, setCategory] = useState("law");
    const [source, setSource] = useState("manual_upload_exam");
    const [subject, setSubject] = useState("");
    const [description, setDescription] = useState("");

    const uploadMutation = trpc.knowledgeBase.uploadPdf.useMutation({
      onSuccess: () => {
        toast.success("考題上傳成功！");
        setIsUploadDialogOpen(false);
        setFiles([]);
        refetchPdfs();
      },
      onError: (error) => {
        toast.error(`上傳失敗：${error.message}`);
      },
    });

    const handleUpload = async () => {
      if (files.length === 0) {
        toast.error("請選擇至少一個 PDF 文件");
        return;
      }

      for (const file of files) {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("type", "exam");
        formData.append("category", category);
        formData.append("source", source);
        formData.append("subject", subject);
        formData.append("description", description);

        // TODO: 實現文件上傳邏輯
        console.log("上傳文件：", file.name);
      }
    };

    return (
      <Dialog open={isUploadDialogOpen} onOpenChange={setIsUploadDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>上傳考題 PDF</DialogTitle>
            <DialogDescription>
              支援批次上傳多個 PDF 文件，系統會自動識別並拆解考題。
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto space-y-4 py-4">
            {/* 來源選擇 */}
            <div className="space-y-2">
              <Label htmlFor="source">PDF 來源 *</Label>
              <Select value={source} onValueChange={setSource}>
                <SelectTrigger>
                  <SelectValue placeholder="選擇來源" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="manual_upload_exam">📝 手動上傳</SelectItem>
                  <SelectItem value="exam_gov_crawler" disabled>
                    🤖 考選部（即將推出）
                  </SelectItem>
                  <SelectItem value="school_crawler" disabled>
                    🎓 指定學校（即將推出）
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* 分類選擇 */}
            <div className="space-y-2">
              <Label htmlFor="category">分類 *</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger>
                  <SelectValue placeholder="選擇分類" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="law">法律</SelectItem>
                  <SelectItem value="medicine">醫學</SelectItem>
                  <SelectItem value="engineering">工程</SelectItem>
                  <SelectItem value="business">商業</SelectItem>
                  <SelectItem value="other">其他</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* 科目 */}
            <div className="space-y-2">
              <Label htmlFor="subject">科目</Label>
              <Input
                id="subject"
                placeholder="例如：民法總則、刑法分則"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
            </div>

            {/* 描述 */}
            <div className="space-y-2">
              <Label htmlFor="description">描述</Label>
              <textarea
                id="description"
                className="w-full min-h-[80px] px-3 py-2 text-sm rounded-md border border-input bg-background"
                placeholder="簡短描述這份考題的內容或來源..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            {/* 文件選擇 */}
            <div className="space-y-2">
              <Label>PDF 檔案 *</Label>
              <Input
                type="file"
                accept=".pdf"
                multiple
                onChange={(e) => {
                  const fileList = e.target.files;
                  if (fileList) {
                    setFiles(Array.from(fileList));
                  }
                }}
              />
              {files.length > 0 && (
                <div className="text-sm text-muted-foreground">
                  已選擇 {files.length} 個檔案
                </div>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsUploadDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={handleUpload} disabled={uploadMutation.isPending}>
              {uploadMutation.isPending ? "上傳中..." : "上傳"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  };

  return (
    <div className="container mx-auto py-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-3xl font-bold">考題管理</h1>
          <p className="text-muted-foreground mt-1">
            管理考古題、模擬試題等考題資源
          </p>
        </div>
        <Button onClick={() => setIsUploadDialogOpen(true)}>
          <Upload className="w-4 h-4 mr-2" />
          上傳考題
        </Button>
      </div>

      {/* 搜索和篩選 */}
      <div className="flex gap-4 mb-6">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="搜尋考題內容..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
          />
        </div>
        <Select value={selectedCategory} onValueChange={setSelectedCategory}>
          <SelectTrigger className="w-[200px]">
            <SelectValue placeholder="所有分類" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">所有分類</SelectItem>
            <SelectItem value="law">法律</SelectItem>
            <SelectItem value="medicine">醫學</SelectItem>
            <SelectItem value="engineering">工程</SelectItem>
            <SelectItem value="business">商業</SelectItem>
            <SelectItem value="other">其他</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* 批次操作區域 */}
      {selectedPdfIds.size > 0 && (
        <Card className="p-4 mb-4 bg-blue-50 border-blue-200">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">
              已選擇 {selectedPdfIds.size} 個考題
            </span>
            <div className="flex gap-2">
              <Button size="sm" variant="default">
                批次拆解題目
              </Button>
              <Button size="sm" variant="destructive">
                <Trash2 className="w-4 h-4 mr-1" />
                批次刪除
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setSelectedPdfIds(new Set())}
              >
                取消選擇
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* 考題列表 */}
      <div className="space-y-4">
        {filteredPdfs.length === 0 ? (
          <Card className="p-12 text-center">
            <FileText className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
            <h3 className="text-lg font-semibold mb-2">尚無考題</h3>
            <p className="text-muted-foreground mb-4">
              開始上傳考題 PDF，系統會自動識別並拆解題目
            </p>
            <Button onClick={() => setIsUploadDialogOpen(true)}>
              <Upload className="w-4 h-4 mr-2" />
              上傳第一個考題
            </Button>
          </Card>
        ) : (
          <div className="grid gap-4">
            {filteredPdfs.map((pdf) => (
              <Card key={pdf.id} className="p-4">
                <div className="flex items-start gap-4">
                  <Checkbox
                    checked={selectedPdfIds.has(pdf.id)}
                    onCheckedChange={(checked) => {
                      const newSet = new Set(selectedPdfIds);
                      if (checked) {
                        newSet.add(pdf.id);
                      } else {
                        newSet.delete(pdf.id);
                      }
                      setSelectedPdfIds(newSet);
                    }}
                  />
                  <div className="flex-1">
                    <h3 className="font-semibold text-lg">{pdf.title}</h3>
                    <div className="flex gap-4 mt-2 text-sm text-muted-foreground">
                      <span>分類：{pdf.category}</span>
                      <span>頁數：{pdf.pageCount || 0}</span>
                      <span>題目數：{pdf.extractedQuestionCount || 0}</span>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline">
                      拆解題目
                    </Button>
                    <Button size="sm" variant="outline">
                      查看題目
                    </Button>
                    <Button size="sm" variant="ghost">
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* 上傳對話框 */}
      <UploadDialog />
    </div>
  );
}
