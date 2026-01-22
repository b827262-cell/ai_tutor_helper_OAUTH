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
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploadProgress, setUploadProgress] = useState<{ [key: string]: { status: 'pending' | 'uploading' | 'success' | 'error', message?: string } }>({});
  const [isSearchMode, setIsSearchMode] = useState(false);

  // 獲取 PDF 列表
  const { data: pdfs, isLoading, refetch } = trpc.knowledgeBase.list.useQuery({
    category: selectedCategory,
  }, {
    enabled: !isSearchMode,
  });

  // 搜索 PDF
  const { data: searchResults, isLoading: isSearching } = trpc.knowledgeBase.search.useQuery({
    keyword: searchKeyword,
  }, {
    enabled: isSearchMode && searchKeyword.length > 0,
  });

  // 獲取啟用的類科列表
  const { data: categories } = trpc.knowledgeBase.getActiveCategories.useQuery();

  // 上傳 PDF mutation
  const uploadPdfMutation = trpc.knowledgeBase.uploadPdf.useMutation({
    onSuccess: () => {
      toast.success("上傳成功");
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
      toast.success("刪除成功");
      refetch();
    },
    onError: (error) => {
      toast.error(`刪除失敗：${error.message}`);
    },
  });

  // 處理批量檔案上傳
  const handleBatchUpload = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    
    const subject = formData.get("subject") as string;
    const description = formData.get("description") as string;

    if (!uploadCategory) {
      toast.error("請選擇分類");
      return;
    }

    if (selectedFiles.length === 0) {
      toast.error("請選擇檔案");
      return;
    }

    let successCount = 0;
    let errorCount = 0;

    // 逐個上傳檔案
    for (const file of selectedFiles) {
      try {
        // 更新狀態為上傳中
        setUploadProgress(prev => ({
          ...prev,
          [file.name]: { status: 'uploading' }
        }));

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
          title: file.name.replace('.pdf', ''), // 使用檔案名作為標題
          category: uploadCategory,
          subject: subject || undefined,
          description: description || undefined,
          fileName: file.name,
          fileUrl: "", // 後端會生成
          fileKey: `knowledge-base/${Date.now()}-${file.name}`,
          fileSize: file.size,
          fileBuffer,
        });

        // 更新狀態為成功
        setUploadProgress(prev => ({
          ...prev,
          [file.name]: { status: 'success' }
        }));
        successCount++;
      } catch (error) {
        console.error(`Upload error for ${file.name}:`, error);
        // 更新狀態為失敗
        setUploadProgress(prev => ({
          ...prev,
          [file.name]: { status: 'error', message: error instanceof Error ? error.message : '未知錯誤' }
        }));
        errorCount++;
      }
    }

    // 顯示結果
    if (successCount > 0) {
      toast.success(`成功上傳 ${successCount} 個檔案`);
    }
    if (errorCount > 0) {
      toast.error(`${errorCount} 個檔案上傳失敗`);
    }

    // 如果全部成功，關閉對話框並重置
    if (errorCount === 0) {
      setIsUploadDialogOpen(false);
      setUploadCategory("");
      setSelectedFiles([]);
      setUploadProgress({});
      refetch();
    }
  };

  // 處理刪除
  const handleDelete = (id: number) => {
    if (confirm("確定要刪除這個 PDF 嗎？")) {
      deletePdfMutation.mutate({ id });
    }
  };

  // 顯示的 PDF 列表（搜索模式或一般模式）
  const displayPdfs = isSearchMode ? searchResults : pdfs;
  const displayLoading = isSearchMode ? isSearching : isLoading;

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
                  支援批量上傳多個 PDF 檔案，系統將自動處理
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-4 py-4">

                <div className="grid gap-2">
                  <Label htmlFor="category">分類 *</Label>
                  <Select value={uploadCategory} onValueChange={setUploadCategory}>
                    <SelectTrigger>
                      <SelectValue placeholder="選擇分類" />
                    </SelectTrigger>
                    <SelectContent>
                      {categories && categories.length > 0 ? (
                        categories.map((cat: any) => (
                          <SelectItem key={cat.id} value={cat.name}>
                            {cat.displayName}
                          </SelectItem>
                        ))
                      ) : (
                        <SelectItem value="other">其他</SelectItem>
                      )}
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
                  <Input 
                    id="file" 
                    name="file" 
                    type="file" 
                    accept=".pdf" 
                    multiple
                    onChange={(e) => {
                      const files = Array.from(e.target.files || []);
                      setSelectedFiles(files);
                      // 初始化上傳進度
                      const progress: any = {};
                      files.forEach(file => {
                        progress[file.name] = { status: 'pending' };
                      });
                      setUploadProgress(progress);
                    }}
                    required 
                  />
                  {selectedFiles.length > 0 && (
                    <div className="mt-2 space-y-1">
                      <p className="text-sm text-muted-foreground">已選擇 {selectedFiles.length} 個檔案</p>
                      <div className="max-h-32 overflow-y-auto space-y-1">
                        {selectedFiles.map((file, index) => (
                          <div key={index} className="flex items-center justify-between text-xs p-2 bg-muted rounded">
                            <span className="truncate flex-1">{file.name}</span>
                            <span className="text-muted-foreground ml-2">{(file.size / 1024 / 1024).toFixed(2)} MB</span>
                            {uploadProgress[file.name] && (
                              <span className={`ml-2 px-2 py-0.5 rounded text-xs ${
                                uploadProgress[file.name].status === 'success' ? 'bg-green-100 text-green-700' :
                                uploadProgress[file.name].status === 'error' ? 'bg-red-100 text-red-700' :
                                uploadProgress[file.name].status === 'uploading' ? 'bg-blue-100 text-blue-700' :
                                'bg-gray-100 text-gray-700'
                              }`}>
                                {uploadProgress[file.name].status === 'success' ? '✓ 成功' :
                                 uploadProgress[file.name].status === 'error' ? '✗ 失敗' :
                                 uploadProgress[file.name].status === 'uploading' ? '上傳中...' :
                                 '等待中'}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
              <DialogFooter>
                <Button type="button" onClick={(e) => {
                  e.preventDefault();
                  const form = document.getElementById('upload-form') as HTMLFormElement;
                  if (form) {
                    handleBatchUpload({ preventDefault: () => {}, currentTarget: form } as any);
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
            placeholder="搜尋 PDF 內容..."
            value={searchKeyword}
            onChange={(e) => {
              const value = e.target.value;
              setSearchKeyword(value);
              setIsSearchMode(value.length > 0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && searchKeyword.length > 0) {
                setIsSearchMode(true);
              }
            }}
            className="pl-10"
          />
          {searchKeyword && (
            <button
              onClick={() => {
                setSearchKeyword("");
                setIsSearchMode(false);
              }}
              className="absolute right-3 top-3 text-muted-foreground hover:text-foreground"
            >
              ×
            </button>
          )}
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
      {displayLoading ? (
        <div className="text-center py-12">載入中...</div>
      ) : displayPdfs && displayPdfs.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {displayPdfs.map((pdf) => (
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
                {isSearchMode && (pdf as any).snippets && (pdf as any).snippets.length > 0 && (
                  <div className="mb-3 p-3 bg-yellow-50 rounded-lg border border-yellow-200">
                    <p className="text-xs font-semibold text-yellow-800 mb-2">搜索結果摘錄：</p>
                    <div className="space-y-1">
                      {(pdf as any).snippets.map((snippet: string, index: number) => (
                        <p key={index} className="text-xs text-gray-700 leading-relaxed">
                          {snippet.split(new RegExp(`(${searchKeyword})`, 'gi')).map((part: string, i: number) => 
                            part.toLowerCase() === searchKeyword.toLowerCase() ? (
                              <mark key={i} className="bg-yellow-300 px-1">{part}</mark>
                            ) : (
                              part
                            )
                          )}
                        </p>
                      ))}
                    </div>
                  </div>
                )}
                <div className="text-xs text-muted-foreground space-y-1 mb-4">
                  <div>頁數：{pdf.pageCount || "未知"}</div>
                  <div>檔案大小：{pdf.fileSize ? `${(pdf.fileSize / 1024 / 1024).toFixed(2)} MB` : "未知"}</div>
                  <div>上傳時間：{new Date(pdf.createdAt).toLocaleDateString("zh-TW")}</div>
                </div>
                <Button
                  className="w-full"
                  variant="outline"
                  onClick={() => setLocation(`/pdf/${pdf.id}`)}
                >
                  <FileText className="w-4 h-4 mr-2" />
                  查看詳情與智能功能
                </Button>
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
