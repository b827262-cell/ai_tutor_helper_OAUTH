/**
 * 高點考古題學習頁面
 * 1. 入口頁：讓學生開啟高點網站取得 PDF 網址，貼入後進入閱讀器
 * 2. 閱讀器頁：嵌入 PdfViewer，上方有「截圖問 AI」和「貼回 AI 筆記」按鈕
 */
import { useState, useRef, lazy, Suspense, useCallback } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ArrowLeft, ExternalLink, FileText, Camera, BookmarkPlus,
  ChevronLeft, ChevronRight, X, Loader2, Save, Check,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";

const PdfViewer = lazy(() => import("@/components/PdfViewer"));
const ImageEditorModal = lazy(() => import("@/components/ImageEditorModal"));

// ─── 貼回筆記卡片型別 ─────────────────────────────────────
type PasteCard = { id: string; content: string; saving: boolean; saved: boolean };

// ─── 主元件 ──────────────────────────────────────────────
export default function GetExamPaper() {
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const utils = trpc.useUtils();

  // ── 入口頁狀態 ──
  const [pdfUrl, setPdfUrl] = useState("");
  const [readerUrl, setReaderUrl] = useState<string | null>(null); // 進入閱讀器後的 URL

  // ── 閱讀器狀態 ──
  const [captureTs, setCaptureTs] = useState(0);
  const [screenshotSrc, setScreenshotSrc] = useState<string | null>(null);
  const [showPastePanel, setShowPastePanel] = useState(false);
  const [pasteCards, setPasteCards] = useState<PasteCard[]>([]);
  const [newCardContent, setNewCardContent] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  // ── 儲存筆記 mutation ──
  const saveNoteMutation = trpc.savedNotes.save.useMutation({
    onSuccess: () => {
      utils.savedNotes.list.invalidate();
      utils.savedNotes.totalCount.invalidate();
    },
  });

  // ── 截圖處理 ──
  const handleCapture = useCallback((dataUrl: string) => {
    setScreenshotSrc(dataUrl);
  }, []);

  const handleScreenshotConfirm = useCallback((editedBase64: string, action?: "note" | "ask") => {
    setScreenshotSrc(null);
    if (action === "ask" || !action) {
      // 截圖問 AI：開啟 AI 問答（跳轉到首頁 AI 助教，帶截圖）
      // 暫存截圖到 sessionStorage，首頁讀取
      try {
        sessionStorage.setItem("ibrain_exam_screenshot", editedBase64);
        toast.success("截圖已準備好，請選擇 AI 助教問答！");
        navigate("/");
      } catch {
        toast.error("截圖暫存失敗");
      }
    } else if (action === "note") {
      // 貼回 AI 筆記：開啟貼回面板
      setShowPastePanel(true);
      toast.success("截圖已準備好，請貼入 AI 回答後儲存！");
    }
  }, [navigate]);

  // ── 新增貼回筆記卡片 ──
  const handleAddCard = () => {
    if (!newCardContent.trim()) return;
    const id = Date.now().toString();
    setPasteCards(prev => [...prev, { id, content: newCardContent.trim(), saving: false, saved: false }]);
    setNewCardContent("");
  };

  // ── 儲存貼回筆記 ──
  const handleSaveCard = async (card: PasteCard) => {
    if (!card.content.trim()) return;
    setPasteCards(prev => prev.map(c => c.id === card.id ? { ...c, saving: true } : c));
    try {
      await saveNoteMutation.mutateAsync({
        title: `高點考古題 第${currentPage}頁 ${new Date().toLocaleDateString('zh-TW')}`,
        content: card.content.trim(),
        folderName: '高點考古題',
        pdfPage: currentPage,
      });
      setPasteCards(prev => prev.map(c => c.id === card.id ? { ...c, saving: false, saved: true } : c));
      toast.success("已儲存到「高點考古題」筆記！");
    } catch {
      setPasteCards(prev => prev.map(c => c.id === card.id ? { ...c, saving: false } : c));
      toast.error("儲存失敗，請稍後再試");
    }
  };

  // ── 進入閱讀器 ──
  const handleOpenReader = () => {
    const url = pdfUrl.trim();
    if (!url) {
      toast.error("請先貼上考古題 PDF 網址");
      return;
    }
    if (!url.toLowerCase().includes(".pdf") && !url.toLowerCase().includes("download")) {
      toast.error("請確認網址是 PDF 格式");
      return;
    }
    setReaderUrl(url);
    setCurrentPage(1);
    setShowPastePanel(false);
    setPasteCards([]);
  };

  // ─────────────────────────────────────────────────────────
  // 閱讀器模式
  // ─────────────────────────────────────────────────────────
  if (readerUrl) {
    return (
      <div className="flex flex-col h-screen bg-gray-100 dark:bg-gray-900 overflow-hidden">
        {/* 頂部工具列 */}
        <div className="flex items-center gap-2 px-3 py-2 bg-card border-b border-border flex-shrink-0">
          {/* 返回按鈕 */}
          <button
            onClick={() => { setReaderUrl(null); setShowPastePanel(false); setPasteCards([]); }}
            className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors flex-shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">返回</span>
          </button>

          <div className="w-px h-5 bg-border mx-1 flex-shrink-0" />

          {/* 標題 */}
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-foreground truncate">📄 高點考古題</p>
            <p className="text-[10px] text-muted-foreground truncate">{readerUrl}</p>
          </div>

          {/* 截圖問 AI 按鈕 */}
          <button
            onClick={() => setCaptureTs(Date.now())}
            className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-violet-600 text-white hover:bg-violet-700 transition-colors flex-shrink-0"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>截圖問 AI</span>
          </button>

          {/* 貼回 AI 筆記按鈕 */}
          <button
            onClick={() => setShowPastePanel(v => !v)}
            className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border transition-colors flex-shrink-0 ${
              showPastePanel
                ? 'bg-amber-500 text-white border-amber-500'
                : 'text-amber-700 border-amber-300 hover:bg-amber-50'
            }`}
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            <span>{showPastePanel ? '關閉筆記' : '貼回AI筆記'}</span>
          </button>
        </div>

        {/* 主體：PDF 閱讀器 + 貼回筆記面板 */}
        <div className="flex flex-1 overflow-hidden justify-center">
          {/* PDF 閱讀器 */}
          <div className={`flex flex-col ${showPastePanel ? 'w-1/2' : 'w-full max-w-4xl'} overflow-hidden transition-all bg-white dark:bg-card shadow-lg`}>
            <Suspense fallback={
              <div className="flex-1 flex items-center justify-center">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
              </div>
            }>
              <PdfViewer
                url={readerUrl}
                className="flex-1"
                showToolbar={true}
                captureTs={captureTs}
                onCapture={handleCapture}
                onPageChange={setCurrentPage}
              />
            </Suspense>
          </div>

          {/* 貼回 AI 筆記面板 */}
          {showPastePanel && (
            <div className="w-1/2 border-l border-border flex flex-col bg-card overflow-hidden">
              {/* 面板標題 */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-border flex-shrink-0">
                <div>
                  <p className="text-sm font-semibold text-foreground">📚 貼回 AI 筆記</p>
                  <p className="text-xs text-muted-foreground">將外部 AI 的解答貼入儲存到「高點考古題」資料夾</p>
                </div>
                <button onClick={() => setShowPastePanel(false)} className="text-muted-foreground hover:text-foreground">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 輸入區 */}
              <div className="p-4 border-b border-border flex-shrink-0">
                <p className="text-xs text-muted-foreground mb-2">
                  在左側 PDF 找到題目 → 截圖問外部 AI（ChatGPT、Gemini 等）→ 複製 AI 回答貼入下方：
                </p>
                <Textarea
                  value={newCardContent}
                  onChange={e => setNewCardContent(e.target.value)}
                  placeholder="貼入 AI 回答內容..."
                  className="text-sm min-h-[100px] resize-none"
                />
                <Button
                  onClick={handleAddCard}
                  disabled={!newCardContent.trim()}
                  size="sm"
                  className="mt-2 w-full gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  加入並儲存到筆記
                </Button>
              </div>

              {/* 已儲存的卡片列表 */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {pasteCards.length === 0 ? (
                  <div className="text-center py-8">
                    <BookmarkPlus className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
                    <p className="text-sm text-muted-foreground">還沒有筆記</p>
                    <p className="text-xs text-muted-foreground/60 mt-1">貼入 AI 回答後點「加入並儲存」</p>
                  </div>
                ) : (
                  pasteCards.map(card => (
                    <div key={card.id} className="bg-background rounded-xl border border-border p-3">
                      <p className="text-xs text-muted-foreground mb-1">第 {currentPage} 頁 · 高點考古題</p>
                      <p className="text-sm whitespace-pre-wrap line-clamp-4">{card.content}</p>
                      <div className="flex items-center justify-between mt-2">
                        {card.saved ? (
                          <span className="flex items-center gap-1 text-xs text-green-600">
                            <Check className="w-3.5 h-3.5" />
                            已儲存到筆記
                          </span>
                        ) : (
                          <button
                            onClick={() => handleSaveCard(card)}
                            disabled={card.saving}
                            className="flex items-center gap-1 text-xs px-2 py-1 rounded-lg bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-50"
                          >
                            {card.saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                            {card.saving ? '儲存中...' : '儲存到筆記'}
                          </button>
                        )}
                        <button
                          onClick={() => setPasteCards(prev => prev.filter(c => c.id !== card.id))}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* 截圖編輯 Modal */}
        {screenshotSrc && (
          <Suspense fallback={null}>
            <ImageEditorModal
              src={screenshotSrc}
              showActionChoice={true}
              onConfirm={handleScreenshotConfirm}
              onCancel={() => setScreenshotSrc(null)}
            />
          </Suspense>
        )}
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────
  // 入口頁模式
  // ─────────────────────────────────────────────────────────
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
          <h1 className="text-2xl font-bold text-foreground mb-2">📝 高點考古題學習</h1>
          <p className="text-muted-foreground text-sm">
            從高點考古題網站取得 PDF 網址，在 iBrain 內直接閱讀並截圖問 AI
          </p>
        </div>

        {/* 步驟一：開啟高點網站 */}
        <div className="bg-white rounded-2xl border border-amber-200 shadow-sm p-5 mb-4">
          <div className="flex items-start gap-3">
            <div className="w-7 h-7 rounded-full bg-amber-500 text-white flex items-center justify-center text-sm font-bold flex-shrink-0 mt-0.5">1</div>
            <div className="flex-1">
              <h3 className="font-semibold text-foreground mb-1">前往高點考古題網站</h3>
              <p className="text-sm text-muted-foreground mb-3">
                點擊下方按鈕，在新視窗開啟高點考古題網站。選擇您需要的考試類組、科目和年度，找到想要的考古題。
              </p>
              <Button
                onClick={() => window.open("https://www.get.com.tw/getroot/exam/", "_blank")}
                className="gap-2 bg-amber-500 hover:bg-amber-600 text-white"
              >
                <ExternalLink className="w-4 h-4" />
                開啟高點考古題網站
              </Button>
              <p className="text-xs text-muted-foreground mt-2">
                🔗 <span className="font-mono text-xs">www.get.com.tw/getroot/exam/</span>（另開新視窗）
              </p>
            </div>
          </div>
        </div>

        {/* 步驟二：複製 PDF 網址 */}
        <div className="bg-white rounded-2xl border border-amber-200 shadow-sm p-5 mb-4">
          <div className="flex items-start gap-3">
            <div className="w-7 h-7 rounded-full bg-amber-500 text-white flex items-center justify-center text-sm font-bold flex-shrink-0 mt-0.5">2</div>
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

        {/* 步驟三：貼上網址並開啟閱讀器 */}
        <div className="bg-white rounded-2xl border border-amber-200 shadow-sm p-5 mb-6">
          <div className="flex items-start gap-3">
            <div className="w-7 h-7 rounded-full bg-amber-500 text-white flex items-center justify-center text-sm font-bold flex-shrink-0 mt-0.5">3</div>
            <div className="flex-1">
              <h3 className="font-semibold text-foreground mb-1">貼上網址，在 iBrain 內閱讀</h3>
              <p className="text-sm text-muted-foreground mb-3">
                將複製的 PDF 網址貼入下方，點擊「開啟 PDF 閱讀器」即可在 iBrain 內直接閱讀，並使用截圖問 AI 和貼回筆記功能。
              </p>
              <Input
                value={pdfUrl}
                onChange={(e) => setPdfUrl(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleOpenReader()}
                placeholder="貼上 PDF 網址，例如：https://fd.get.com.tw/Paper/KP/114/128491.pdf"
                className="text-sm font-mono mb-3"
              />
              <Button
                onClick={handleOpenReader}
                disabled={!pdfUrl.trim()}
                className="w-full gap-2 bg-blue-600 hover:bg-blue-700 text-white"
              >
                <FileText className="w-4 h-4" />
                開啟 PDF 閱讀器（含截圖問 AI）
              </Button>
            </div>
          </div>
        </div>

        {/* 功能說明 */}
        <div className="bg-gradient-to-r from-violet-50 to-amber-50 rounded-2xl border border-violet-100 p-5">
          <h3 className="font-semibold text-foreground mb-3">📖 閱讀器功能說明</h3>
          <div className="space-y-2">
            <div className="flex items-start gap-2">
              <Camera className="w-4 h-4 text-violet-600 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-foreground">截圖問 AI</p>
                <p className="text-xs text-muted-foreground">截取 PDF 畫面，選擇「貼到 AI 問答」讓 AI 助教解題，或「匯入手寫筆記」</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <BookmarkPlus className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-foreground">貼回 AI 筆記</p>
                <p className="text-xs text-muted-foreground">在外部 AI（ChatGPT、Gemini 等）取得解答後，貼回儲存到「高點考古題」筆記資料夾</p>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
