import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";

interface PdfViewerProps {
  pdfId: number;
  initialPage?: number;
}

export function PdfViewer({ pdfId, initialPage = 1 }: PdfViewerProps) {
  const { user } = useAuth();
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [jumpToPage, setJumpToPage] = useState("");

  // 獲取頁面內容
  const { data: pageData, isLoading } = trpc.knowledgeBase.getPageContent.useQuery({
    pdfId,
    pageNumber: currentPage,
  });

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

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!pageData) {
    return (
      <Card>
        <CardContent className="p-6">
          <p className="text-center text-muted-foreground">無法載入頁面內容</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <span>{pageData.pdfTitle}</span>
          <span className="text-sm font-normal text-muted-foreground">
            第 {currentPage} / {pageData.totalPages} 頁
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {/* 頁面內容 */}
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
