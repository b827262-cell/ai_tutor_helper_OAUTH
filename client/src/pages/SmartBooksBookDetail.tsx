import React, { useState, useRef, useEffect, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { emitDeductCredits } from "@/components/CoinAnimation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  BookOpen,
  Lock,
  Unlock,
  ChevronLeft,
  ChevronRight,
  Send,
  Loader2,
  ShoppingCart,
  CheckCircle,
  MessageSquare,
  BookMarked,
  RefreshCw,
  ExternalLink,
  AlertCircle,
  BarChart3,
  X,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Coins,
  Coffee,
  Trophy,
  BookOpenCheck,
  ChevronDown,
  Zap,
  Bookmark,
  BookmarkCheck,
  Trash2,
  FileText,
  Pencil,
  Save,
  NotebookPen,
  RotateCcw,
} from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import { Streamdown } from "streamdown";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useLocation } from "wouter";
import { ImageEditModal } from "@/components/ImageEditModal";
import { ImageIcon, Camera, BookmarkPlus, Download, ZoomIn, ZoomOut } from "lucide-react";
import { stripOptionPrefix } from "@/lib/stripOptionPrefix";
import { useTTS } from "@/hooks/useTTS";
import { SpeakingWave } from "@/components/SpeakingWave";
import DrawingCanvas from "@/components/DrawingCanvas";
import PdfViewer from "@/components/PdfViewer";
import ImageEditorModal from "@/components/ImageEditorModal";

import { ProgressDashboard, BookQuizTab, BookQATab, BookQATabWithEssay, SavedNotebook, BookExamTab, BookLivePracticeTab } from "./SmartBooksBookTabs";

export function BookDetail({
  book,
  onBack,
  onSelectChapter,
  isAdmin = false,
}: {
  book: any;
  onBack: () => void;
  onSelectChapter: (chapter: any) => void;
  isAdmin?: boolean;
}) {
  const { data, isLoading } = trpc.smartBookStudent.getChapters.useQuery({ bookId: book.id });
  const [showProgress, setShowProgress] = useState(false);
  const [activeTab, setActiveTab] = useState<'chapters' | 'notebook' | 'credits' | 'quiz' | 'qa' | 'exam' | 'live-practice'>('chapters');
  // 邊看 PDF 邊寫筆記模式
  const [splitNoteMode, setSplitNoteMode] = useState(false);
  const [splitNotePage, setSplitNotePage] = useState(1);
  const [splitNoteCaptureTs, setSplitNoteCaptureTs] = useState(0);
  const [splitNoteId, setSplitNoteId] = useState<number | null>(null);
  const [splitNoteJson, setSplitNoteJson] = useState<string | undefined>(undefined);
  const [splitNoteBg, setSplitNoteBg] = useState<string | null>(null);
  // 截圖裁切 Modal 狀態
  const [splitNoteCropModal, setSplitNoteCropModal] = useState<string | null>(null); // 存放截圖 dataUrl
  // 截圖匹入手寫筆記用
  const [splitNoteImportScreenshot, setSplitNoteImportScreenshot] = useState<string | null>(null);
  // PDF 縮放比例
  const [splitNoteScale, setSplitNoteScale] = React.useState(1.0);
  // 是否為手動截圖（手動截圖才顯示 Modal）
  const splitNoteManualCaptureRef = React.useRef(false);
  const splitNoteUtils = trpc.useUtils();
  const saveSplitNoteMutation = trpc.pdfImageNotes.save.useMutation({
    onSuccess: (d) => {
      setSplitNoteId(d.id);
      splitNoteUtils.pdfImageNotes.listByBook.invalidate({ bookId: book.id });
      toast.success('筆記已儲存');
    },
    onError: () => toast.error('儲存失敗'),
  });
  const [quizTabKey, setQuizTabKey] = useState(0); // 每次點精選考題 tab 遞增，強制 BookQuizTab 重新掛載以重置 mode
  const creditsQuery = trpc.smartBookLearning.getCreditHistory.useQuery(
    { bookId: book.id, page: 1, pageSize: 30 },
    { enabled: activeTab === 'credits' }
  );
  const myCreditsQuery = trpc.smartBookLearning.getCredits.useQuery(
    { bookId: book.id },
    { enabled: activeTab === 'credits' }
  );
  const qaQuery = trpc.smartBookStudent.getBookQA.useQuery(
    { bookId: book.id },
    { enabled: activeTab === 'qa' }
  );
  const essayQuery = trpc.examSetStudent.listEssayQuestions.useQuery(
    { smartBookId: book.id },
    { enabled: activeTab === 'qa' }
  );
  const utils = trpc.useUtils();
  const handleQACreditsChange = () => {
    utils.smartBookLearning.getCredits.invalidate({ bookId: book.id });
  };
  // 查詢是否有手寫筆記（始終啟用，確保按鈕狀態正確）
  const { data: bookImageNotes } = trpc.pdfImageNotes.listByBook.useQuery(
    { bookId: book.id },
    { staleTime: 0 }
  );
  const hasImageNotes = bookImageNotes && bookImageNotes.length > 0;

  // 如果是「邊看 PDF 邊寫筆記」模式，顯示全螢幕分割版面
  if (splitNoteMode && book.pdfUrl) {
    return (
      <div className="fixed inset-0 z-50 bg-background flex flex-col">
        {/* 頂部工具列 */}
        <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-muted/40 flex-shrink-0">
          <button
            onClick={() => { setSplitNoteMode(false); setSplitNoteBg(null); setSplitNoteId(null); setSplitNoteJson(undefined); }}
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground px-2 py-1 rounded-md hover:bg-muted"
          >
            <X className="w-4 h-4" />
            <span>隱藏</span>
          </button>
          <span className="text-sm font-medium text-foreground flex-1 text-center truncate">{book.title} — 邊看 PDF 邊寫筆記</span>
          {/* PDF 縮放按鈕 */}
          <div className="flex items-center gap-0.5 border border-border rounded-lg overflow-hidden">
            <button
              onClick={() => setSplitNoteScale(s => Math.max(0.5, Math.round((s - 0.1) * 10) / 10))}
              disabled={splitNoteScale <= 0.5}
              className="p-1.5 hover:bg-muted disabled:opacity-30 text-muted-foreground"
              title="縮小 (-10%)"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setSplitNoteScale(1.0)}
              className="px-1.5 py-1 text-xs text-muted-foreground hover:text-foreground min-w-[44px] text-center"
              title="點擊回到 100%"
            >
              {Math.round(splitNoteScale * 100)}%
            </button>
            <button
              onClick={() => setSplitNoteScale(s => Math.min(2.0, Math.round((s + 0.1) * 10) / 10))}
              disabled={splitNoteScale >= 2.0}
              className="p-1.5 hover:bg-muted disabled:opacity-30 text-muted-foreground"
              title="放大 (+10%)"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
          <span className="text-xs text-muted-foreground">P.{splitNotePage}</span>
        </div>
        {/* 左 PDF + 右畫板 */}
        <div className="flex flex-1 overflow-hidden">
          {/* 左側 PDF */}
          <div className="flex-1 overflow-hidden border-r border-border relative" style={{ minWidth: 0 }}>
            <PdfViewer
              url={book.pdfUrl}
              showToolbar={true}
              scale={splitNoteScale}
              onScaleChange={(s) => setSplitNoteScale(s)}
              externalPage={splitNotePage}
              captureTs={splitNoteCaptureTs}
              onCapture={(dataUrl) => {
                if (splitNoteManualCaptureRef.current) {
                  // 手動截圖：顯示裁切+選擇 Modal
                  splitNoteManualCaptureRef.current = false;
                  setSplitNoteCropModal(dataUrl);
                } else {
                  // 自動截圖：直接設為畫板背景
                  setSplitNoteBg(dataUrl);
                }
              }}
              onPageChange={(p) => {
                setSplitNotePage(p);
                // 換頁後稍延觸發截圖（確保 PDF 已渲染完成）
                setTimeout(() => setSplitNoteCaptureTs(Date.now()), 400);
              }}
              onCaptureReady={() => {
                // PDF 渲染完成後自動截圖一次作為畫板背景
                setTimeout(() => setSplitNoteCaptureTs(Date.now()), 600);
              }}
            />
            {/* 截圖按鈕：手動觸發截圖並顯示裁切+選擇 Modal */}
            <div className="absolute bottom-4 right-4 z-10">
              <button
                onClick={() => {
                  splitNoteManualCaptureRef.current = true;
                  setSplitNoteCaptureTs(Date.now());
                }}
                className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium px-3 py-1.5 rounded-lg shadow-md transition-all"
              >
                <Camera className="w-3.5 h-3.5" />
                截圖
              </button>
            </div>
          </div>
          {/* 右側畫板 */}
          <div className="flex flex-col" style={{ width: '50%', minWidth: 320, maxWidth: 700 }}>
            <DrawingCanvas
              backgroundImage={splitNoteBg ?? undefined}
              initialPagesJson={splitNoteJson}
              initialScreenshot={splitNoteImportScreenshot ?? undefined}
              noteMode={true}
              submitLabel="完成並關閉"
              saveLabel="儲存筆記"
              onSave={(imageDataUrl, pagesJson) => {
                setSplitNoteJson(pagesJson);
                saveSplitNoteMutation.mutate({
                  bookId: book.id,
                  pageNumber: splitNotePage,
                  imageDataUrl,
                  drawingJson: pagesJson,
                  id: splitNoteId ?? undefined,
                });
              }}
              onSubmit={(imageDataUrl, pagesJson) => {
                // 先儲存再關閉（等 mutation 完成再關閉，避免元件被卸載導致中斷）
                if (imageDataUrl) {
                  saveSplitNoteMutation.mutate(
                    {
                      bookId: book.id,
                      pageNumber: splitNotePage,
                      imageDataUrl,
                      drawingJson: pagesJson,
                      id: splitNoteId ?? undefined,
                    },
                    {
                      onSettled: () => {
                        setSplitNoteMode(false); setSplitNoteBg(null); setSplitNoteId(null); setSplitNoteJson(undefined);
                      }
                    }
                  );
                } else {
                  setSplitNoteMode(false); setSplitNoteBg(null); setSplitNoteId(null); setSplitNoteJson(undefined);
                }
              }}
              onCancel={() => { setSplitNoteMode(false); setSplitNoteBg(null); setSplitNoteId(null); setSplitNoteJson(undefined); setSplitNoteImportScreenshot(null); }}
              onNewNote={() => { setSplitNoteId(null); setSplitNoteJson(undefined); setSplitNoteImportScreenshot(null); }}
            />
          </div>
        </div>
        {/* 截圖裁切 + 選擇 Modal */}
        {splitNoteCropModal && (
          <ImageEditorModal
            src={splitNoteCropModal}
            onCancel={() => setSplitNoteCropModal(null)}
            showActionChoice={true}
            onConfirm={(croppedUrl, action) => {
              setSplitNoteCropModal(null);
              if (action === 'note') {
                // 匹入手寫筆記
                setSplitNoteImportScreenshot(croppedUrl);
              } else {
                // 貼到 AI 問答（設為畫板背景）
                setSplitNoteBg(croppedUrl);
              }
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="bg-gray-50">
      {/* 書本封面橫幅 */}
      <div className="bg-gradient-to-br from-blue-600 to-indigo-700 text-white">
        <div className="max-w-3xl mx-auto px-4 py-8">
          <Button variant="ghost" className="text-white/80 hover:text-white mb-4 -ml-2" onClick={onBack}>
            <ChevronLeft className="w-4 h-4 mr-1" />
            返回書單
          </Button>
          <div className="flex gap-6 items-start">
            <div className="w-24 h-32 bg-white/20 rounded-lg flex items-center justify-center shrink-0">
              {book.coverImageUrl ? (
                <img src={book.coverImageUrl} alt={book.title} className="w-full h-full object-cover rounded-lg" />
              ) : (
                <BookOpen className="w-10 h-10 text-white/60" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <h1 className="text-xl font-bold mb-1">{book.title}</h1>
              {book.author && <p className="text-white/70 text-sm mb-2">{book.author}</p>}
              {book.description && <p className="text-white/80 text-sm line-clamp-3">{book.description}</p>}
              {/* 總頁數已隱藏 */}
            </div>
          </div>
        </div>
      </div>

      {/* Tab 切換列 */}
      <div className="bg-white border-b sticky top-0 z-10">
        <div className="max-w-3xl mx-auto">
          <div className="flex overflow-x-auto scrollbar-hide" style={{ WebkitOverflowScrolling: 'touch', scrollbarWidth: 'none' }}>
            <button
              onClick={() => setActiveTab('chapters')}
              className={`flex items-center gap-1 px-3 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap flex-shrink-0 ${
                activeTab === 'chapters'
                  ? 'border-blue-600 text-blue-700'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <BookMarked className="w-4 h-4" />
              章節目錄
            </button>
            <button
              onClick={() => { setActiveTab('quiz'); setQuizTabKey(k => k + 1); }}
              className={`flex items-center gap-1 px-3 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap flex-shrink-0 ${
                activeTab === 'quiz'
                  ? 'border-green-600 text-green-700'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <span className="text-base">🎯</span>
              精選考題
            </button>
            <button
              onClick={() => setActiveTab('qa')}
              className={`flex items-center gap-1 px-3 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap flex-shrink-0 ${
                activeTab === 'qa'
                  ? 'border-orange-600 text-orange-700'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <span className="text-base">💬</span>
              精選簡答
            </button>
            <button
              onClick={() => setActiveTab('exam')}
              className={`flex items-center gap-1 px-3 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap flex-shrink-0 ${
                activeTab === 'exam'
                  ? 'border-red-600 text-red-700'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <span className="text-base">📝</span>
              考古題
            </button>
            <button
              onClick={() => setActiveTab('live-practice')}
              className={`flex items-center gap-1 px-3 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap flex-shrink-0 ${
                activeTab === 'live-practice'
                  ? 'border-amber-600 text-amber-700'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <span className="text-base">🔀</span>
              活題練習
            </button>
            <button
              onClick={() => setActiveTab('notebook')}
              className={`flex items-center gap-1 px-3 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap flex-shrink-0 ${
                activeTab === 'notebook'
                  ? 'border-purple-600 text-purple-700'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <NotebookPen className="w-4 h-4" />
              📌 收藏筆記本
            </button>
            <button
              onClick={() => setActiveTab('credits')}
              className={`flex items-center gap-1 px-3 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap flex-shrink-0 ${
                activeTab === 'credits'
                  ? 'border-yellow-600 text-yellow-700'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <Coins className="w-4 h-4" />
              💰 我的點數
            </button>
          </div>
        </div>
      </div>

      {/* 內容區 */}
      <div className="max-w-3xl mx-auto px-4 py-6">
        {activeTab === 'chapters' ? (
          <>
            {isLoading ? (
              <div className="flex items-center justify-center h-40">
                <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
              </div>
            ) : data?.chapters?.length === 0 ? (
              <div className="text-center py-12 text-gray-400">
                <BookOpen className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p>此書本尚未設定章節</p>
              </div>
            ) : (
              <ChapterList chapters={data?.chapters || []} onSelectChapter={onSelectChapter} pageOffset={book.pageOffset || 0} isAdmin={isAdmin} />
            )}
          </>
        ) : activeTab === 'credits' ? (
          <div className="space-y-4">
            {/* 點數概覽 */}
            <div className="bg-gradient-to-r from-yellow-50 to-amber-50 border border-yellow-200 rounded-xl p-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-yellow-100 flex items-center justify-center shrink-0">
                  <Coins className="w-6 h-6 text-yellow-600" />
                </div>
                <div className="flex-1">
                  <p className="text-sm text-yellow-700 font-medium mb-2">本書可用點數</p>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="bg-amber-50 rounded-lg px-2 py-1.5 text-center">
                      <p className="text-xs text-amber-600">書本贈點</p>
                      <p className="text-lg font-bold text-amber-700">{myCreditsQuery.isLoading ? '...' : (myCreditsQuery.data?.balance ?? 0)}</p>
                    </div>
                    <div className="bg-yellow-50 rounded-lg px-2 py-1.5 text-center">
                      <p className="text-xs text-yellow-600">今日點數</p>
                      <p className="text-lg font-bold text-yellow-700">{myCreditsQuery.isLoading ? '...' : (myCreditsQuery.data?.dailyBalance ?? 0)}</p>
                    </div>
                    <div className="bg-blue-50 rounded-lg px-2 py-1.5 text-center">
                      <p className="text-xs text-blue-600">永久點數</p>
                      <p className="text-lg font-bold text-blue-700">{myCreditsQuery.isLoading ? '...' : (myCreditsQuery.data?.accountPermanentCredits ?? 0)}</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            {/* 今日已賺點數進度條 */}
            <div className="bg-white border border-gray-100 rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-semibold text-gray-700">&#127942; 今日已賺點數</span>
                <span className="text-sm font-bold text-orange-600">
                  {myCreditsQuery.isLoading ? '...' : (myCreditsQuery.data?.todayEarned ?? 0)}
                  <span className="text-gray-400 font-normal"> / 100 點</span>
                </span>
              </div>
              <div className="w-full bg-gray-100 rounded-full h-3 overflow-hidden">
                <div
                  className="h-3 rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.min(100, ((myCreditsQuery.data?.todayEarned ?? 0) / 100) * 100)}%`,
                    background: (myCreditsQuery.data?.todayEarned ?? 0) >= 100
                      ? 'linear-gradient(90deg, #f59e0b, #ef4444)'
                      : 'linear-gradient(90deg, #f59e0b, #fbbf24)',
                  }}
                />
              </div>
              <p className="text-xs text-gray-400 mt-1.5">
                {(myCreditsQuery.data?.todayEarned ?? 0) >= 100
                  ? '今日已達到最高上限！明天再來賺更多點數'
                  : `還可賺 ${100 - (myCreditsQuery.data?.todayEarned ?? 0)} 點！去做模擬考試答對題目賺點`
                }
              </p>
            </div>

            {/* 點數明細列表 */}
            <div>
              <h3 className="text-sm font-semibold text-gray-600 mb-3">點數變動記錄</h3>
              {creditsQuery.isLoading ? (
                <div className="flex items-center justify-center h-24">
                  <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
                </div>
              ) : creditsQuery.data?.transactions?.length === 0 ? (
                <div className="text-center py-8 text-gray-400">
                  <Coins className="w-10 h-10 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">尚無點數記錄</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {creditsQuery.data?.transactions?.map((tx: any) => (
                    <div key={tx.id} className="flex items-center justify-between bg-white border rounded-lg px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm ${
                          tx.amount > 0 ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-600'
                        }`}>
                          {tx.amount > 0 ? '+' : ''}
                        </div>
                        <div>
                          <p className="text-sm font-medium text-gray-800">{tx.description || ({
                            'first_unlock': '首次解鎖書本贈點',
                            'ask_question': 'AI 問答扣點',
                            'challenge_reward': '挑戰獎勵',
                            'chapter_verify': '章節驗證獎勵',
                            'admin_grant': '管理員贈點',
                            'daily_grant': '每日登入贈點',
                            'qa_view': '查看精選簡答扣點',
                            'quiz_reward': '模擬考試答對獎勵',
                            'chapter_quiz_deduct': '章節精選考題扣點',
                            'mock_exam_deduct': '模擬考試扣點',
                          } as Record<string, string>)[tx.type] || tx.type}</p>
                          <p className="text-xs text-gray-400">{new Date(typeof tx.createdAt === 'string' && !tx.createdAt.endsWith('Z') ? tx.createdAt + 'Z' : tx.createdAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className={`text-sm font-bold ${
                          tx.amount > 0 ? 'text-green-600' : 'text-red-500'
                        }`}>
                          {tx.amount > 0 ? '+' : ''}{tx.amount}
                        </p>
                        <p className="text-xs text-gray-400">餘 {tx.balanceAfter}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : activeTab === 'quiz' ? (
          <BookQuizTab key={quizTabKey} bookId={book.id} chapters={data?.chapters || []} />
        ) : activeTab === 'qa' ? (
          <BookQATabWithEssay
            bookId={book.id}
            qaData={qaQuery.data}
            isLoading={qaQuery.isLoading}
            onCreditsChange={handleQACreditsChange}
            essayQuestions={essayQuery.data ?? []}
            essayLoading={essayQuery.isLoading}
          />
        ) : activeTab === 'exam' ? (
          <BookExamTab bookId={book.id} />
        ) : activeTab === 'live-practice' ? (
          <BookLivePracticeTab bookId={book.id} />
        ) : (
          <>
            {book.pdfUrl && (
              <div className="mb-4">
                {hasImageNotes ? (
                  // 有筆記：顯示查看筆記按鈕
                  <button
                    onClick={() => { setSplitNoteMode(true); setSplitNotePage(1); setSplitNoteId(null); setSplitNoteJson(undefined); setSplitNoteBg(null); }}
                    className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white text-sm font-medium py-3 rounded-xl shadow-sm transition-all"
                  >
                    <BookOpen className="w-4 h-4" />
                    查看手寫筆記
                    <span className="text-xs opacity-80">({bookImageNotes!.length} 頁筆記)</span>
                  </button>
                ) : (
                  // 無筆記：顯示手寫筆記按鈕
                  <button
                    onClick={() => { setSplitNoteMode(true); setSplitNotePage(1); setSplitNoteId(null); setSplitNoteJson(undefined); setSplitNoteBg(null); }}
                    className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700 text-white text-sm font-medium py-3 rounded-xl shadow-sm transition-all"
                  >
                    <NotebookPen className="w-4 h-4" />
                    手寫筆記
                    <span className="text-xs opacity-80">(左 PDF 右畫板)</span>
                  </button>
                )}
              </div>
            )}
            <SavedNotebook bookId={book.id} />
          </>
        )}
      </div>

      {/* 進度儀表板 Modal */}
      {showProgress && (
        <ProgressDashboard bookId={book.id} onClose={() => setShowProgress(false)} />
      )}
    </div>
  );
}

// ===== 章節列表元件（支援子主題展開） =====
export function ChapterList({ chapters, onSelectChapter, pageOffset = 0, isAdmin = false }: { chapters: any[]; onSelectChapter: (ch: any) => void; pageOffset?: number; isAdmin?: boolean }) {
  const toBookPage = (page: number) => page; // startPage/endPage 已是書本印刷頁碼，不需再減 pageOffset
  const [expandedId, setExpandedId] = useState<number | null>(null);
  // 只顯示主章節（無 parentChapterId）
  const mainChapters = chapters.filter((ch: any) => !ch.parentChapterId);
  const getSubTopics = (chId: number) => chapters.filter((ch: any) => ch.parentChapterId === chId);

  return (
    <div className="space-y-2">
      {mainChapters.map((chapter: any, idx: number) => {
        const subTopics = getSubTopics(chapter.id);
        const hasSubs = subTopics.length > 0;
        const isExpanded = expandedId === chapter.id;
        // 沒有知識點的章節：學生無法進入，管理者可進入但顯示警告
        const chapterHasLessonPoints = hasSubs
          ? subTopics.some((st: any) => st.hasLessonPoints)
          : (chapter.hasLessonPoints ?? false);
        const isLocked = !hasSubs && !chapterHasLessonPoints && !isAdmin;
        const showNoLessonWarning = !hasSubs && !chapterHasLessonPoints && isAdmin;
        return (
          <div key={chapter.id}>
            <div
              className={`w-full bg-white border rounded-xl p-4 text-left transition-all group ${
                hasSubs ? "cursor-default" : isLocked ? "opacity-60 cursor-not-allowed" : "hover:border-blue-400 hover:shadow-sm cursor-pointer"
              } ${isExpanded ? "border-blue-300 shadow-sm" : ""} ${showNoLessonWarning ? "border-orange-300 bg-orange-50" : ""}`}
              onClick={() => {
                if (hasSubs) {
                  setExpandedId(isExpanded ? null : chapter.id);
                } else if (!isLocked) {
                  onSelectChapter(chapter);
                }
              }}
            >
              <div className="flex items-center gap-4">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                  hasSubs ? "bg-purple-50 group-hover:bg-purple-100" : "bg-blue-50 group-hover:bg-blue-100"
                }`}>
                  <span className={`font-bold text-sm ${hasSubs ? "text-purple-600" : "text-blue-600"}`}>{idx + 1}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className={`font-medium text-sm transition-colors ${
                    hasSubs ? "group-hover:text-purple-600" : "group-hover:text-blue-600"
                  }`}>{chapter.title}</p>
                  {hasSubs && (
                    <p className="text-xs text-purple-500 mt-0.5">{subTopics.length} 個子主題，點擊選擇學習內容</p>
                  )}
                  {isLocked && (
                    <p className="text-xs text-gray-400 mt-0.5 flex items-center gap-1">
                      <Lock className="w-3 h-3" />尚未開放
                    </p>
                  )}
                  {showNoLessonWarning && (
                    <p className="text-xs text-orange-600 mt-0.5 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3" />尚未設定知識點，無法發布
                    </p>
                  )}
                  {!hasSubs && ((chapter as any).lessonTotal > 0 ? (chapter as any).lessonCompleted > 0 : (chapter.progress ?? 0) > 0) && (
                    <div className="mt-1.5 flex items-center gap-2">
                      <Progress value={chapter.progress ?? 0} className="h-1.5 flex-1" />
                      {(chapter as any).lessonTotal > 0 ? (
                        <span className="text-xs text-gray-400 shrink-0">{(chapter as any).lessonCompleted}/{(chapter as any).lessonTotal}</span>
                      ) : (
                        <span className="text-xs text-gray-400 shrink-0">{chapter.progress}%</span>
                      )}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!hasSubs && (chapter.progress ?? 0) >= 80 && (
                    <CheckCircle className="w-4 h-4 text-green-500" />
                  )}
                  {hasSubs ? (
                    <ChevronRight className={`w-4 h-4 text-purple-400 transition-transform ${isExpanded ? "rotate-90" : ""}`} />
                  ) : (
                    <>
                      <MessageSquare className="w-4 h-4 text-gray-300 group-hover:text-blue-400 transition-colors" />
                      <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-blue-400 transition-colors" />
                    </>
                  )}
                </div>
              </div>
            </div>
            {/* 子主題列表 */}
            {hasSubs && isExpanded && (
              <div className="ml-6 mt-1 space-y-1">
                {subTopics.map((st: any) => {
                  const stLocked = !(st.hasLessonPoints ?? false) && !isAdmin;
                  const stWarn = !(st.hasLessonPoints ?? false) && isAdmin;
                  return (
                  <button
                    key={st.id}
                    className={`w-full border rounded-xl p-3 text-left transition-all group ${
                      stLocked
                        ? "bg-gray-50 border-gray-200 opacity-60 cursor-not-allowed"
                        : stWarn
                        ? "bg-orange-50 border-orange-200 hover:border-orange-400 hover:shadow-sm"
                        : "bg-purple-50 border-purple-200 hover:border-purple-400 hover:bg-purple-100 hover:shadow-sm"
                    }`}
                    onClick={() => { if (!stLocked) onSelectChapter(st); }}
                    disabled={stLocked}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-2 h-2 rounded-full shrink-0 mt-0.5 ${stLocked ? "bg-gray-300" : stWarn ? "bg-orange-400" : "bg-purple-400"}`} />
                      <div className="flex-1 min-w-0">
                        <p className={`font-medium text-sm ${
                          stLocked ? "text-gray-400" : stWarn ? "text-orange-800" : "text-purple-800 group-hover:text-purple-900"
                        }`}>{st.title}</p>
                        {stLocked && <p className="text-xs text-gray-400 mt-0.5 flex items-center gap-1"><Lock className="w-3 h-3" />尚未開放</p>}
                        {stWarn && <p className="text-xs text-orange-600 mt-0.5 flex items-center gap-1"><AlertCircle className="w-3 h-3" />尚未設定知識點，無法發布</p>}
                        {(st.progress ?? 0) > 0 && (
                          <div className="mt-1 flex items-center gap-2">
                            <Progress value={st.progress ?? 0} className="h-1 flex-1" />
                            <span className="text-xs text-gray-400 shrink-0">{st.progress}%</span>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {(st.progress ?? 0) >= 80 && <CheckCircle className="w-3.5 h-3.5 text-green-500" />}
                        {!stLocked && <ChevronRight className={`w-3.5 h-3.5 ${stWarn ? "text-orange-300 group-hover:text-orange-500" : "text-purple-300 group-hover:text-purple-500"}`} />}
                      </div>
                    </div>
                  </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ===== 移除頁碼連結（學生端不顯示 PDF，頁碼僅作純文字）=====
// 直接使用 Streamdown 渲染 Markdown，不需要 parsePageReferences

// ===== 章節學習頁面（引導式 AI 對話） =====
