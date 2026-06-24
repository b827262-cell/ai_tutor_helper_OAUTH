import { useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ArrowLeft, ExternalLink, FileText, Clipboard, CheckCircle2, BookOpen, Lightbulb } from "lucide-react";
import { toast } from "sonner";

export default function GetExamPaper() {
  const [, navigate] = useLocation();
  const [pdfUrl, setPdfUrl] = useState("");
  const [copied, setCopied] = useState(false);

  const isValidPdfUrl = pdfUrl.trim().toLowerCase().includes(".pdf") || pdfUrl.trim().toLowerCase().includes("download");

  // 開啟高點考古題網站
  const handleOpenGetSite = () => {
    window.open("https://cpa.get.com.tw/Exam/List.aspx", "_blank");
  };

  // 複製 PDF 網址到剪貼簿
  const handleCopyUrl = async () => {
    if (!pdfUrl.trim()) return;
    try {
      await navigator.clipboard.writeText(pdfUrl.trim());
      setCopied(true);
      toast.success("已複製 PDF 網址！");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("複製失敗，請手動複製");
    }
  };

  // 開啟 PDF 並進入智能書本
  const handleOpenPdf = () => {
    if (!pdfUrl.trim()) {
      toast.error("請先貼上考古題 PDF 網址");
      return;
    }
    // 在新分頁開啟 PDF
    window.open(pdfUrl.trim(), "_blank");
  };

  // 前往智能書本頁面（讓管理員新增此 PDF 為書本）
  const handleGoToSmartBooks = () => {
    navigate("/smart-books");
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-amber-50 to-white">
      <div className="max-w-2xl mx-auto px-4 py-8">

        {/* 返回按鈕 */}
        <button
          onClick={() => navigate("/")}
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          返回首頁
        </button>

        {/* 標題 */}
        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-amber-100 flex items-center justify-center mx-auto mb-4">
            <FileText className="w-8 h-8 text-amber-600" />
          </div>
          <h1 className="text-2xl font-bold text-foreground mb-2">📝 考古題學習</h1>
          <p className="text-muted-foreground text-sm">
            從高點考古題網站取得 PDF 網址，用 AI 助教幫你解題
          </p>
        </div>

        {/* 步驟一：開啟高點網站 */}
        <div className="bg-white rounded-2xl border border-amber-200 shadow-sm p-5 mb-4">
          <div className="flex items-start gap-3">
            <div className="w-7 h-7 rounded-full bg-amber-500 text-white flex items-center justify-center text-sm font-bold flex-shrink-0 mt-0.5">
              1
            </div>
            <div className="flex-1">
              <h3 className="font-semibold text-foreground mb-1">前往高點考古題網站</h3>
              <p className="text-sm text-muted-foreground mb-3">
                點擊下方按鈕，在新視窗開啟高點考古題網站。選擇您需要的考試類組、科目和年度，找到想要的 PDF。
              </p>
              <Button
                onClick={handleOpenGetSite}
                className="gap-2 bg-amber-500 hover:bg-amber-600 text-white"
              >
                <ExternalLink className="w-4 h-4" />
                開啟高點考古題網站
              </Button>
              <p className="text-xs text-muted-foreground mt-2">
                🔗 <span className="font-mono text-xs">cpa.get.com.tw/Exam/List.aspx</span>（另開新視窗）
              </p>
            </div>
          </div>
        </div>

        {/* 步驟二：複製 PDF 網址 */}
        <div className="bg-white rounded-2xl border border-amber-200 shadow-sm p-5 mb-4">
          <div className="flex items-start gap-3">
            <div className="w-7 h-7 rounded-full bg-amber-500 text-white flex items-center justify-center text-sm font-bold flex-shrink-0 mt-0.5">
              2
            </div>
            <div className="flex-1">
              <h3 className="font-semibold text-foreground mb-1">複製 PDF 網址</h3>
              <p className="text-sm text-muted-foreground mb-2">
                在高點網站找到想要的考古題後，<strong>右鍵點擊下載連結</strong> → 選擇「複製連結網址」，即可取得 PDF 直連網址。
              </p>
              <div className="bg-amber-50 rounded-xl p-3 text-xs text-amber-800 border border-amber-100">
                <p className="font-medium mb-1">💡 範例網址格式：</p>
                <p className="font-mono break-all">https://fd.get.com.tw/Paper/KP/114/128491.pdf</p>
              </div>
            </div>
          </div>
        </div>

        {/* 步驟三：貼上網址 */}
        <div className="bg-white rounded-2xl border border-amber-200 shadow-sm p-5 mb-4">
          <div className="flex items-start gap-3">
            <div className="w-7 h-7 rounded-full bg-amber-500 text-white flex items-center justify-center text-sm font-bold flex-shrink-0 mt-0.5">
              3
            </div>
            <div className="flex-1">
              <h3 className="font-semibold text-foreground mb-1">貼上 PDF 網址</h3>
              <p className="text-sm text-muted-foreground mb-3">
                將複製的 PDF 網址貼入下方輸入框：
              </p>
              <div className="flex gap-2">
                <Input
                  value={pdfUrl}
                  onChange={(e) => setPdfUrl(e.target.value)}
                  placeholder="貼上 PDF 網址，例如：https://fd.get.com.tw/Paper/KP/114/128491.pdf"
                  className="text-sm font-mono"
                />
              </div>
              {pdfUrl.trim() && (
                <div className="flex gap-2 mt-3">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleCopyUrl}
                    className="gap-1.5"
                  >
                    {copied ? <CheckCircle2 className="w-4 h-4 text-green-500" /> : <Clipboard className="w-4 h-4" />}
                    {copied ? "已複製" : "複製網址"}
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleOpenPdf}
                    className="gap-1.5 bg-blue-600 hover:bg-blue-700 text-white"
                  >
                    <FileText className="w-4 h-4" />
                    開啟 PDF 閱讀
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 步驟四：用 AI 學習 */}
        <div className="bg-white rounded-2xl border border-amber-200 shadow-sm p-5 mb-6">
          <div className="flex items-start gap-3">
            <div className="w-7 h-7 rounded-full bg-amber-500 text-white flex items-center justify-center text-sm font-bold flex-shrink-0 mt-0.5">
              4
            </div>
            <div className="flex-1">
              <h3 className="font-semibold text-foreground mb-1">用 AI 助教解題</h3>
              <p className="text-sm text-muted-foreground mb-3">
                開啟 PDF 後，有兩種方式讓 AI 助教幫你學習：
              </p>
              <div className="space-y-2">
                <div className="bg-blue-50 rounded-xl p-3 border border-blue-100">
                  <p className="text-sm font-medium text-blue-800 mb-1">📸 截圖問 AI（推薦）</p>
                  <p className="text-xs text-blue-700">
                    在 PDF 中截取題目畫面 → 回到 iBrain → 點選任一 AI 助教 → 上傳截圖 → 讓 AI 詳細解說
                  </p>
                </div>
                <div className="bg-green-50 rounded-xl p-3 border border-green-100">
                  <p className="text-sm font-medium text-green-800 mb-1">📚 加入智能書本（進階）</p>
                  <p className="text-xs text-green-700">
                    聯繫管理員將此 PDF 加入智能書本系統，即可在書本內直接截圖問 AI、做筆記、出題練習
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 快速入口 */}
        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => navigate("/")}
            className="flex flex-col items-center gap-2 p-4 bg-white rounded-2xl border border-gray-200 hover:border-primary/40 hover:shadow-md transition-all text-center"
          >
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
              <Lightbulb className="w-5 h-5 text-primary" />
            </div>
            <div>
              <p className="font-semibold text-sm text-foreground">AI 助教問答</p>
              <p className="text-xs text-muted-foreground mt-0.5">截圖上傳直接問</p>
            </div>
          </button>
          <button
            onClick={handleGoToSmartBooks}
            className="flex flex-col items-center gap-2 p-4 bg-white rounded-2xl border border-gray-200 hover:border-primary/40 hover:shadow-md transition-all text-center"
          >
            <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center">
              <BookOpen className="w-5 h-5 text-indigo-600" />
            </div>
            <div>
              <p className="font-semibold text-sm text-foreground">智能書本</p>
              <p className="text-xs text-muted-foreground mt-0.5">書本內截圖問 AI</p>
            </div>
          </button>
        </div>

      </div>
    </div>
  );
}
