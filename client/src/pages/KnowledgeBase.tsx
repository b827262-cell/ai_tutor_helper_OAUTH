import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Upload, Trash2, FileText, Search, Settings } from "lucide-react";
import { useLocation } from "wouter";

export function KnowledgeBase() {
  const [, setLocation] = useLocation();
  const [searchKeyword, setSearchKeyword] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string | undefined>();
  const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);
  const [uploadCategory, setUploadCategory] = useState<string>("");

  // 獲取 PDF 列表
  const { data: pdfs, isLoading, refetch } = trpc.knowledgeBase.list.useQuery({
    category: selectedCategory,
  });

  // 上傳 PDF mutation
  const uploadPdfMutation = trpc.knowledgeBase.uploadPdf.useMutation({
    onSuccess: () => {
      toast.success("PDF 上傳成功！");
      setIsUploadDialogOpen(false);
      refetch();
    },
    onError: (error) => {
      toast.error(`上傳失敗：${error.message}`);
    },
  });

  // 刪除 PDF mutation
  const deletePdfMutation = trpc.knowledgeBase.delete.useMutation({
    onSuccess: () => {
      toast.success("PDF 已刪除");
      refetch();
    },
    onError: (error) => {
      toast.error(`刪除失敗：${error.message}`);
    },
  });

  // 處理檔案上傳
  const handleFileUpload = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    
    const title = formData.get("title") as string;
    const subject = formData.get("subject") as string;
    const description = formData.get("description") as string;
    const file = formData.get("file") as File;

    if (!title || !uploadCategory) {
      toast.error("請填寫標題和選擇分類");
      return;
    }

    if (!file) {
      toast.error("請選擇檔案");
      return;
    }

    try {
      // 讀取檔案為 Base64
      const arrayBuffer = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const fileBuffer = btoa(binary);

      // 調用 API（後端會處理 S3 上傳）
      await uploadPdfMutation.mutateAsync({
        title,
        category: uploadCategory,
        subject: subject || undefined,
        description: description || undefined,
        fileName: file.name,
        fileUrl: "", // 後端會生成
        fileKey: `knowledge-base/${Date.now()}-${file.name}`,
        fileSize: file.size,
        fileBuffer,
      });
      
      // 重置表單
      console.log('Upload successful!');
      setUploadCategory("");
    } catch (error) {
      console.error("Upload error:", error);
      toast.error(`上傳失敗：${error instanceof Error ? error.message : '未知錯誤'}`);
    }
  };

  // 處理刪除
  const handleDelete = (id: number) => {
    if (confirm("確定要刪除這個 PDF 嗎？")) {
      deletePdfMutation.mutate({ id });
    }
  };

  // 篩選後的 PDF 列表
  const filteredPdfs = pdfs?.filter((pdf) => {
    if (!searchKeyword) return true;
    return (
      pdf.title.toLowerCase().includes(searchKeyword.toLowerCase()) ||
      pdf.category.toLowerCase().includes(searchKeyword.toLowerCase())
    );
  });

  return (
    <div className="container mx-auto py-8">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-3xl font-bold">PDF 知識庫管理</h1>
          <p className="text-muted-foreground mt-2">
            管理公司內部教材和講義
          </p>
        </div>
        
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setLocation("/admin/pdf-categories")}>
            <Settings className="mr-2 h-4 w-4" />
            類科管理
          </Button>
          <Dialog open={isUploadDialogOpen} onOpenChange={setIsUploadDialogOpen}>
            <DialogTrigger asChild>
              <Button>
              <Upload className="mr-2 h-4 w-4" />
              上傳 PDF
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[500px]">
            <form id="upload-form">
              <DialogHeader>
                <DialogTitle>上傳 PDF 到知識庫</DialogTitle>
                <DialogDescription>
                  上傳教材或講義，AI 將自動解析內容
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-4 py-4">
                <div className="grid gap-2">
                  <Label htmlFor="title">標題 *</Label>
                  <Input id="title" name="title" required placeholder="例如：民法總則講義" />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="category">分類 *</Label>
                  <Select value={uploadCategory} onValueChange={setUploadCategory}>
                    <SelectTrigger>
                      <SelectValue placeholder="選擇分類" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="law">法律</SelectItem>
                      <SelectItem value="accounting">會計</SelectItem>
                      <SelectItem value="finance">財務</SelectItem>
                      <SelectItem value="management">管理</SelectItem>
                      <SelectItem value="other">其他</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="subject">科目</Label>
                  <Input id="subject" name="subject" placeholder="例如：民法總則" />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="description">描述</Label>
                  <Textarea id="description" name="description" placeholder="簡短描述這份教材..." />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="file">PDF 檔案 *</Label>
                  <Input id="file" name="file" type="file" accept=".pdf" required />
                </div>
              </div>
              <DialogFooter>
                <Button type="button" onClick={(e) => {
                  e.preventDefault();
                  const form = document.getElementById('upload-form') as HTMLFormElement;
                  if (form) {
                    handleFileUpload({ preventDefault: () => {}, currentTarget: form } as any);
                  }
                }} disabled={uploadPdfMutation.isPending}>
                  {uploadPdfMutation.isPending ? "上傳中..." : "上傳"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* 搜尋和篩選 */}
      <div className="flex gap-4 mb-6">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="搜尋標題或分類..."
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
            className="pl-10"
          />
        </div>
        <Select value={selectedCategory} onValueChange={(value) => setSelectedCategory(value === "all" ? undefined : value)}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="所有分類" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">所有分類</SelectItem>
            <SelectItem value="law">法律</SelectItem>
            <SelectItem value="accounting">會計</SelectItem>
            <SelectItem value="finance">財務</SelectItem>
            <SelectItem value="management">管理</SelectItem>
            <SelectItem value="other">其他</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* PDF 列表 */}
      {isLoading ? (
        <div className="text-center py-12">載入中...</div>
      ) : filteredPdfs && filteredPdfs.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredPdfs.map((pdf) => (
            <Card key={pdf.id}>
              <CardHeader>
                <div className="flex items-start justify-between">
                  <FileText className="h-8 w-8 text-primary" />
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleDelete(pdf.id)}
                    disabled={deletePdfMutation.isPending}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <CardTitle className="text-lg">{pdf.title}</CardTitle>
                <CardDescription>
                  {pdf.category} {pdf.subject && `· ${pdf.subject}`}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {pdf.description && (
                  <p className="text-sm text-muted-foreground mb-2">
                    {pdf.description}
                  </p>
                )}
                <div className="text-xs text-muted-foreground space-y-1">
                  <div>頁數：{pdf.pageCount || "未知"}</div>
                  <div>檔案大小：{pdf.fileSize ? `${(pdf.fileSize / 1024 / 1024).toFixed(2)} MB` : "未知"}</div>
                  <div>上傳時間：{new Date(pdf.createdAt).toLocaleDateString("zh-TW")}</div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="py-12 text-center">
            <FileText className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <p className="text-muted-foreground">尚無 PDF 資料</p>
            <p className="text-sm text-muted-foreground mt-2">
              點擊上方「上傳 PDF」按鈕開始添加教材
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
