import { useState, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChevronLeft, ChevronRight, Loader2, Edit, Eye, Save, RefreshCw, Download, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/_core/hooks/useAuth";

interface PdfViewerProps {
  pdfId: number;
  initialPage?: number;
}

export function PdfViewer({ pdfId, initialPage = 1 }: PdfViewerProps) {
  const { user } = useAuth();
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [jumpToPage, setJumpToPage] = useState("");
  const [isEditMode, setIsEditMode] = useState(false);
  const [editedContent, setEditedContent] = useState("");

  // 獲取頁面內容
  const { data: pageData, isLoading, refetch } = trpc.knowledgeBase.getPageContent.useQuery({
    pdfId,
    pageNumber: currentPage,
  });

  // 獲取 PDF 資訊（用於獲取原始 PDF URL）
  const { data: pdfInfo, isLoading: isPdfInfoLoading } = trpc.knowledgeBase.getById.useQuery({ id: pdfId });

  // 更新頁面內容 mutation
  const updatePageMutation = trpc.knowledgeBase.updatePageContent.useMutation({
    onSuccess: () => {
      toast.success("儲存成功");
      refetch();
    },
    onError: (error: any) => {
      toast.error(`儲存失敗：${error.message}`);
    },
  });

  // 當頁面內容變化時，更新編輯內容
  useEffect(() => {
    if (pageData?.pageContent) {
      setEditedContent(pageData.pageContent);
    }
  }, [pageData?.pageContent]);

  const handlePrevPage = () => {
    if (currentPage > 1) {
      setCurrentPage(currentPage - 1);
    }
  };

  const handleNextPage = () => {
    if (pageData && pageData.totalPages && currentPage < pageData.totalPages) {
      setCurrentPage(currentPage + 1);
    }
  };

  const handleJumpToPage = () => {
    const page = parseInt(jumpToPage);
    if (page >= 1 && pageData && pageData.totalPages && page <= pageData.totalPages) {
      setCurrentPage(page);
      setJumpToPage("");
    }
  };

  const handleSaveContent = () => {
    updatePageMutation.mutate({
      pdfId,
      pageNumber: currentPage,
      content: editedContent,
    });
  };

  const handleReExtract = async () => {
    if (confirm("確定要重新提取這一頁的內容嗎？這將覆蓋現有的編輯內容。")) {
      // TODO: 實作重新提取 API
      toast.info("重新提取功能尚未實作");
    }
  };

  if (isLoading || isPdfInfoLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!pageData) {
    // 如果有保留原始 PDF，顯示原始 PDF
    if (pdfInfo?.originalPdfUrl) {
      return (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span>{pdfInfo.title}</span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const a = document.createElement('a');
                    a.href = pdfInfo.originalPdfUrl!;
                    a.download = pdfInfo.fileName;
                    a.click();
                  }}
                >
                  <Download className="w-4 h-4 mr-1" />
                  下載
                </Button>
              </div>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                <p className="text-sm font-medium text-yellow-800 mb-2">
                  ⚠️ 此 PDF 尚未解析或解析失敗
                </p>
                <p className="text-xs text-yellow-700">
                  可能原因：
                </p>
                <ul className="text-xs text-yellow-700 list-disc list-inside mt-1 space-y-1">
                  <li>這是掃描版 PDF（圖片格式），沒有可提取的文字層</li>
                  <li>PDF 檔案損壞或格式不支援</li>
                  <li>PDF 內容被加密或受保護</li>
                </ul>
                <p className="text-xs text-yellow-700 mt-2">
                  以下顯示原始 PDF 檔案。如需解析，請嘗試：
                </p>
                <ul className="text-xs text-yellow-700 list-disc list-inside mt-1 space-y-1">
                  <li>使用 OCR 工具轉換後再上傳</li>
                  <li>如果是加密 PDF，請先解除保護</li>
                  <li>或者直接截圖/拍照上傳圖片檔案</li>
                </ul>
              </div>
              <iframe
                src={pdfInfo.originalPdfUrl}
                className="w-full h-[800px] border rounded-lg"
                title="原始 PDF"
              />
            </div>
          </CardContent>
        </Card>
      );
    }
    
    return (
      <Card>
        <CardContent className="p-6">
          <p className="text-center text-muted-foreground">無法載入頁面內容</p>
          <p className="text-sm text-center text-muted-foreground mt-2">
            此 PDF 尚未解析，且未保留原始 PDF 檔案。
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <span>{pageData.pdfTitle}</span>
          <div className="flex items-center gap-2">
            {pdfInfo?.originalPdfUrl && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => window.open(pdfInfo.originalPdfUrl!, '_blank')}
                >
                  <ExternalLink className="w-4 h-4 mr-1" />
                  查看原始 PDF
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const a = document.createElement('a');
                    a.href = pdfInfo.originalPdfUrl!;
                    a.download = pdfInfo.fileName;
                    a.click();
                  }}
                >
                  <Download className="w-4 h-4 mr-1" />
                  下載
                </Button>
              </>
            )}
            <Button
              variant={isEditMode ? "default" : "outline"}
              size="sm"
              onClick={() => setIsEditMode(!isEditMode)}
            >
              {isEditMode ? (
                <>
                  <Eye className="w-4 h-4 mr-1" />
                  查看模式
                </>
              ) : (
                <>
                  <Edit className="w-4 h-4 mr-1" />
                  編輯模式
                </>
              )}
            </Button>
            <span className="text-sm font-normal text-muted-foreground">
              第 {currentPage} / {pageData.totalPages} 頁
            </span>
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {/* 頁面內容 */}
        {isEditMode && pdfInfo?.originalPdfUrl ? (
          // 編輯模式：左右分割佈局
          <div className="grid grid-cols-2 gap-4">
            {/* 左側：原始 PDF */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium">原始 PDF</h3>
              </div>
              <div className="border border-border rounded-lg overflow-hidden" style={{ height: '600px' }}>
                <iframe
                  src={`${pdfInfo.originalPdfUrl}#page=${currentPage}`}
                  className="w-full h-full"
                  title="原始 PDF"
                />
              </div>
            </div>

            {/* 右側：可編輯文字 */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium">提取的文字內容</h3>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleReExtract}
                  >
                    <RefreshCw className="w-4 h-4 mr-1" />
                    重新提取
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleSaveContent}
                    disabled={updatePageMutation.isPending}
                  >
                    <Save className="w-4 h-4 mr-1" />
                    {updatePageMutation.isPending ? "儲存中..." : "儲存"}
                  </Button>
                </div>
              </div>
              <Textarea
                value={editedContent}
                onChange={(e) => setEditedContent(e.target.value)}
                className="font-mono text-sm"
                style={{ height: '600px', resize: 'none' }}
                placeholder="提取的文字內容..."
              />
            </div>
          </div>
        ) : isEditMode && !pdfInfo?.originalPdfUrl ? (
          // 編輯模式但沒有原始 PDF
          <div className="space-y-4">
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
              <p className="text-sm text-yellow-800">
                此 PDF 未保留原始檔案，無法使用左右分割比對功能。您可以直接編輯提取的文字內容。
              </p>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium">提取的文字內容</h3>
                <Button
                  size="sm"
                  onClick={handleSaveContent}
                  disabled={updatePageMutation.isPending}
                >
                  <Save className="w-4 h-4 mr-1" />
                  {updatePageMutation.isPending ? "儲存中..." : "儲存"}
                </Button>
              </div>
              <Textarea
                value={editedContent}
                onChange={(e) => setEditedContent(e.target.value)}
                className="font-mono text-sm"
                style={{ height: '600px', resize: 'none' }}
                placeholder="提取的文字內容..."
              />
            </div>
          </div>
        ) : (
          // 查看模式
          <div className="relative">
            {/* 浮水印 */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-10 select-none">
              <div className="text-6xl font-bold text-gray-500 rotate-[-45deg]">
                {user?.name || "學習者"}
              </div>
            </div>

            {/* 內容區域 */}
            <div className="bg-white p-6 rounded-lg border border-border min-h-[400px] relative">
              <div className="prose max-w-none">
                <p className="whitespace-pre-wrap">{pageData.pageContent}</p>
              </div>
            </div>
          </div>
        )}

        {/* 導航控制 */}
        <div className="flex items-center justify-between mt-4">
          <Button
            variant="outline"
            onClick={handlePrevPage}
            disabled={currentPage === 1}
          >
            <ChevronLeft className="w-4 h-4 mr-2" />
            上一頁
          </Button>

          <div className="flex items-center gap-2">
            <Input
              type="number"
              placeholder="頁碼"
              value={jumpToPage}
              onChange={(e) => setJumpToPage(e.target.value)}
              onKeyPress={(e) => {
                if (e.key === "Enter") {
                  handleJumpToPage();
                }
              }}
              className="w-20"
              min={1}
              max={pageData.totalPages || undefined}
            />
            <Button variant="outline" onClick={handleJumpToPage}>
              跳轉
            </Button>
          </div>

          <Button
            variant="outline"
            onClick={handleNextPage}
            disabled={currentPage === pageData.totalPages}
          >
            下一頁
            <ChevronRight className="w-4 h-4 ml-2" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
