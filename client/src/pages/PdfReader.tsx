import { useParams } from "wouter";
import { useSearch } from "wouter/use-browser-location";
import { PdfViewer } from "@/components/PdfViewer";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { useLocation } from "wouter";

export default function PdfReader() {
  const params = useParams();
  const search = useSearch();
  const [, setLocation] = useLocation();
  
  const pdfId = parseInt(params.id || "0");
  const urlParams = new URLSearchParams(search);
  const initialPage = parseInt(urlParams.get("page") || "1");

  if (!pdfId || isNaN(pdfId)) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="text-center">
          <p className="text-muted-foreground">無效的 PDF ID</p>
          <Button className="mt-4" onClick={() => setLocation("/knowledge-base")}>
            返回知識庫
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8">
        {/* 返回按鈕 */}
        <Button
          variant="ghost"
          className="mb-4"
          onClick={() => window.history.back()}
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          返回
        </Button>

        {/* PDF 閱讀器 */}
        <PdfViewer pdfId={pdfId} initialPage={initialPage} />
      </div>
    </div>
  );
}
