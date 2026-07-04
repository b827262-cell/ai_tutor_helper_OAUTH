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
import {
  getCleanSmartBookCategoryName,
  SMART_BOOK_CATEGORY_ICON_SRC,
} from "@/lib/smartBookCategoryDisplay";
import { stripOptionPrefix } from "@/lib/stripOptionPrefix";
import { useTTS } from "@/hooks/useTTS";
import { SpeakingWave } from "@/components/SpeakingWave";
import DrawingCanvas from "@/components/DrawingCanvas";
import PdfViewer from "@/components/PdfViewer";
import ImageEditorModal from "@/components/ImageEditorModal";

function renderCategoryIcon() {
  return (
    <img
      src={SMART_BOOK_CATEGORY_ICON_SRC}
      alt=""
      className="h-7 w-7 rounded-md object-contain"
    />
  );
}

export function ProgressDashboard({
  bookId,
  onClose,
}: {
  bookId: number;
  onClose: () => void;
}) {
  const { data, isLoading } = trpc.smartBookStudent.getProgress.useQuery({ bookId });

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-blue-600" />
            學習進度儀表板
          </DialogTitle>
        </DialogHeader>
        <div className="mt-2 space-y-4">
          {isLoading ? (
            <div className="flex items-center justify-center h-40">
              <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
            </div>
          ) : data ? (
            <>
              {/* 整體進度 */}
              <div className="bg-blue-50 rounded-xl p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium text-blue-800">整體學習進度</span>
                  <span className="text-lg font-bold text-blue-600">{data.overallProgress}%</span>
                </div>
                <Progress value={data.overallProgress} className="h-3" />
                <p className="text-xs text-blue-600 mt-2">
                  已完成 {data.completedChapters} / {data.totalChapters} 個章節（完成度 ≥ 80%）
                </p>
              </div>

              {/* 各章節進度 */}
              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                {data.chapters.map((ch, chIdx) => (
                  <div key={ch.id} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-gray-700 truncate max-w-[70%]">
                        Ch.{chIdx + 1} {ch.title}
                      </span>
                      <span className="text-xs text-gray-500 shrink-0 ml-2">
                        {ch.progressPercent}%
                        {ch.progressPercent >= 80 && (
                          <CheckCircle className="w-3 h-3 text-green-500 inline ml-1" />
                        )}
                      </span>
                    </div>
                    <Progress
                      value={ch.progressPercent}
                      className="h-2"
                    />
                    {/* 上次讀到頁碼已隱藏 */}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="text-center py-10 text-gray-400">
              <BarChart3 className="w-10 h-10 mx-auto mb-2 opacity-30" />
              <p className="text-sm">尚無學習記錄</p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ===== 多書交叉問答介面 =====
function MultiBookChat({ books, onBack }: { books: any[]; onBack: () => void }) {
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const sendMutation = trpc.smartBookStudent.sendMultiBookMessage.useMutation();
  const bottomRef = React.useRef<HTMLDivElement>(null);

  const bookTitles = books.map(b => b.title).join('、');

  const handleSend = async () => {
    const msg = input.trim();
    if (!msg || loading) return;
    setInput('');
    const newHistory = [...messages, { role: 'user' as const, content: msg }];
    setMessages(newHistory);
    setLoading(true);
    try {
      const res = await sendMutation.mutateAsync({
        bookIds: books.map(b => b.id),
        message: msg,
        history: messages.slice(-10),
      });
      setMessages([...newHistory, { role: 'assistant' as const, content: res.content }]);
    } catch (e: any) {
      toast.error(e.message || 'AI 回應失敗');
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  return (
    <div className="flex flex-col h-full max-w-3xl mx-auto">
      {/* 頂部 */}
      <div className="flex items-center gap-3 p-4 border-b bg-white">
        <button onClick={onBack} className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800">
          <ChevronLeft className="w-4 h-4" />
          返回
        </button>
        <div className="flex-1 min-w-0">
          <p className="text-xs text-indigo-500 font-medium">多書交叉問答</p>
          <p className="text-sm font-semibold truncate">{bookTitles}</p>
        </div>
      </div>

      {/* 書本標籤 */}
      <div className="flex flex-wrap gap-2 px-4 py-2 bg-indigo-50 border-b">
        {books.map(b => (
          <span key={b.id} className="text-xs bg-white border border-indigo-200 text-indigo-600 px-2 py-0.5 rounded-full">
            {b.coverImageUrl ? <img src={b.coverImageUrl} alt="" className="inline w-4 h-4 object-contain mr-1 rounded" /> : null}
            {b.title}
          </span>
        ))}
      </div>

      {/* 對話區 */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && (
          <div className="text-center py-16 text-gray-400">
            <MessageSquare className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p className="text-sm">可以直接問跨書本的問題</p>
            <p className="text-xs mt-1 text-gray-300">AI 會標明答案來自哪本書</p>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
              m.role === 'user'
                ? 'bg-indigo-600 text-white'
                : 'bg-white border border-gray-100 shadow-sm text-gray-800'
            }`}>
              {m.role === 'assistant' ? (
                <ReactMarkdown remarkPlugins={[remarkGfm]} className="prose prose-sm max-w-none">{m.content}</ReactMarkdown>
              ) : m.content}
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="bg-white border border-gray-100 shadow-sm rounded-2xl px-4 py-3">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* 輸入區 */}
      <div className="p-4 border-t bg-white">
        <div className="flex gap-2">
          <input
            className="flex-1 border rounded-xl px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
            placeholder="輸入問題，AI 會跨書本搜尋回答..."
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleSend()}
            disabled={loading}
          />
          <Button size="sm" onClick={handleSend} disabled={loading || !input.trim()} className="rounded-xl">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ===== 書本列表頁 =====
function BookList({ onSelectBook }: { onSelectBook: (book: any) => void }) {
  const { data: books, isLoading } = trpc.smartBookStudent.list.useQuery();
  const { data: categories, isLoading: catLoading } = trpc.smartBookStudent.listCategories.useQuery();
  // 第一層：選定的類科 ID（null = 顯示類科列表）
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  // 多書勾選
  const [selectedBookIds, setSelectedBookIds] = useState<Set<number>>(new Set());
  const [showMultiChat, setShowMultiChat] = useState(false);

  const loading = isLoading || catLoading;

  if (loading) {
    return (
      <div className="p-4 max-w-3xl mx-auto">
        <div className="mb-6">
          <div className="h-7 w-36 bg-gray-200 rounded animate-pulse mb-2" />
          <div className="h-4 w-52 bg-gray-100 rounded animate-pulse" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-white border rounded-xl p-5 animate-pulse">
              <div className="h-8 w-8 bg-gray-200 rounded mb-3" />
              <div className="h-5 w-24 bg-gray-200 rounded mb-2" />
              <div className="h-3 w-16 bg-gray-100 rounded" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 第二層：顯示選定類科下的書本清單
  // 多書問答介面
  if (showMultiChat && selectedCategoryId !== null) {
    const selectedCat = categories?.find(c => c.id === selectedCategoryId);
    const catBooks = books?.filter(b => (b as any).categoryId === selectedCategoryId) ?? [];
    const selectedBooks = catBooks.filter(b => selectedBookIds.has(b.id));
    return (
      <MultiBookChat
        books={selectedBooks}
        onBack={() => setShowMultiChat(false)}
      />
    );
  }

  if (selectedCategoryId !== null) {
    const selectedCat = categories?.find(c => c.id === selectedCategoryId);
    const catBooks = books?.filter(b => (b as any).categoryId === selectedCategoryId) ?? [];
    const isUncategorized = selectedCategoryId === -1;
    const displayBooks = isUncategorized
      ? (books?.filter(b => !(b as any).categoryId) ?? [])
      : catBooks;

    return (
      <div className="p-4 max-w-3xl mx-auto">
        {/* 頁頭列 */}
        <div className="flex items-center gap-3 mb-4">
          <button
            onClick={() => { setSelectedCategoryId(null); setSelectedBookIds(new Set()); }}
            className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            返回類科
          </button>
          <div className="flex items-center gap-2 flex-1">
            <span className="text-xl">{renderCategoryIcon()}</span>
            <h1 className="text-xl font-bold" style={{ color: selectedCat?.color ?? '#6366f1' }}>
              {getCleanSmartBookCategoryName(selectedCat)}
            </h1>
            <span className="text-sm text-gray-400">({displayBooks.length} 本)</span>
          </div>
        </div>

        {/* 多書問答提示 */}
        {displayBooks.length > 1 && (
          <div className="mb-4 p-3 bg-indigo-50 rounded-xl border border-indigo-100">
            <p className="text-xs text-indigo-600 font-medium mb-2">💡 勾選多本書，進行跨書本交叉問答</p>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="text-xs"
                onClick={() => {
                  if (selectedBookIds.size === displayBooks.length) {
                    setSelectedBookIds(new Set());
                  } else {
                    setSelectedBookIds(new Set(displayBooks.map(b => b.id)));
                  }
                }}
              >
                {selectedBookIds.size === displayBooks.length ? '取消全選' : '全選'}
              </Button>
              {selectedBookIds.size >= 2 && (
                <Button
                  size="sm"
                  className="text-xs bg-indigo-600 hover:bg-indigo-700"
                  onClick={() => setShowMultiChat(true)}
                >
                  <MessageSquare className="w-3 h-3 mr-1" />
                  多書問答（{selectedBookIds.size} 本）
                </Button>
              )}
              {selectedBookIds.size === 1 && (
                <span className="text-xs text-gray-400">再勾選 1 本以上即可開始多書問答</span>
              )}
            </div>
          </div>
        )}

        {/* 書本清單（垂直清單式） */}
        {displayBooks.length === 0 ? (
          <div className="text-center py-20 text-gray-400">
            <BookOpen className="w-16 h-16 mx-auto mb-4 opacity-30" />
            <p className="text-lg">此類科尚無書本</p>
          </div>
        ) : (
          <div className="space-y-3">
            {displayBooks.map((book, idx) => {
              const isChecked = selectedBookIds.has(book.id);
              return (
                <div
                  key={book.id}
                  className={`flex items-center gap-4 bg-white border rounded-xl p-4 transition-all ${
                    isChecked ? 'border-indigo-400 shadow-md bg-indigo-50/30' : 'hover:shadow-md hover:border-indigo-200'
                  }`}
                >
                  {/* 勾選框 */}
                  <button
                    className={`w-6 h-6 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
                      isChecked ? 'bg-indigo-600 border-indigo-600' : 'border-gray-300 hover:border-indigo-400'
                    }`}
                    onClick={e => {
                      e.stopPropagation();
                      setSelectedBookIds(prev => {
                        const next = new Set(prev);
                        if (next.has(book.id)) next.delete(book.id);
                        else next.add(book.id);
                        return next;
                      });
                    }}
                  >
                    {isChecked && <CheckCircle className="w-4 h-4 text-white" />}
                  </button>
                  {/* 封面縮略圖 */}
                  <div
                    className="w-14 h-20 rounded-lg overflow-hidden flex-shrink-0 bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center cursor-pointer"
                    onClick={() => onSelectBook(book)}
                  >
                    {book.coverImageUrl ? (
                      <img src={book.coverImageUrl} alt={book.title} className="w-full h-full object-contain" />
                    ) : (
                      <BookOpen className="w-7 h-7 text-blue-200" />
                    )}
                  </div>
                  {/* 書本資訊 */}
                  <div className="flex-1 min-w-0 cursor-pointer" onClick={() => onSelectBook(book)}>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs font-bold text-indigo-500 bg-indigo-50 px-2 py-0.5 rounded-full">Vol.{idx + 1}</span>
                    </div>
                    <h3 className="font-semibold text-sm hover:text-indigo-600 transition-colors line-clamp-2 leading-snug">{book.title}</h3>
                    {book.author && <p className="text-xs text-gray-400 mt-1">{book.author}</p>}
                  </div>
                  <ChevronRight className="w-5 h-5 text-gray-300 hover:text-indigo-400 flex-shrink-0 transition-colors cursor-pointer" onClick={() => onSelectBook(book)} />
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // 第一層：按類科分組的一頁式書封網格
  const allCategories = categories ?? [];
  const uncatBooks = books?.filter(b => !Number((b as any).categoryId)) ?? [];

  const totalBooks = (books?.length ?? 0);

  return (
    <div className="p-4 max-w-4xl mx-auto">
      {/* 標題 */}
      <div className="mb-6">
        <h1 className="text-xl font-bold flex items-center gap-2">
          <BookOpen className="w-6 h-6 text-blue-600" />
          智能書本
        </h1>
        <p className="text-gray-500 text-xs mt-1">點擊書封，開始 AI 引導式學習</p>
      </div>

      {totalBooks === 0 ? (
        <div className="text-center py-20 text-gray-400">
          <BookOpen className="w-16 h-16 mx-auto mb-4 opacity-30" />
          <p className="text-lg">目前沒有可用的書本</p>
          <p className="text-sm mt-1">請稍後再來查看</p>
        </div>
      ) : (
        <div className="space-y-8">
          {/* 按類科分組顯示 */}
          {allCategories.map(cat => {
            const catBooks = (books?.filter(b => Number((b as any).categoryId) === Number(cat.id)) ?? [])
              .sort((a, b) => ((a as any).sortOrder ?? 0) - ((b as any).sortOrder ?? 0));
            if (catBooks.length === 0) return null;
            return (
              <div key={cat.id}>
                {/* 類科大標題 */}
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-xl">{renderCategoryIcon()}</span>
                  <h2 className="text-base font-bold" style={{ color: cat.color }}>
                    {getCleanSmartBookCategoryName(cat)}
                  </h2>
                  <span className="text-xs text-gray-400 ml-1">{catBooks.length} 本</span>
                  <div className="flex-1 h-px bg-gray-100 ml-2" />
                </div>
                {/* 書封網格 */}
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
                  {catBooks.map(book => (
                    <div
                      key={book.id}
                      className="cursor-pointer group"
                      onClick={() => onSelectBook(book)}
                    >
                      <div className="aspect-[3/4] rounded-lg overflow-hidden bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center shadow-sm group-hover:shadow-md transition-shadow">
                        {book.coverImageUrl ? (
                          <img src={book.coverImageUrl} alt={book.title} className="w-full h-full object-contain" />
                        ) : (
                          <BookOpen className="w-8 h-8 text-blue-200" />
                        )}
                      </div>
                      <p className="text-xs font-medium mt-1.5 leading-snug line-clamp-2 text-gray-700 group-hover:text-indigo-600 transition-colors">{book.title}</p>
                      {book.author && <p className="text-xs text-gray-400 mt-0.5 truncate">{book.author}</p>}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          {/* 未分類的書本 */}
          {uncatBooks.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-3">
                <span className="text-xl">📂</span>
                <h2 className="text-base font-bold text-gray-600">其他書本</h2>
                <span className="text-xs text-gray-400 ml-1">{uncatBooks.length} 本</span>
                <div className="flex-1 h-px bg-gray-100 ml-2" />
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
                {uncatBooks.map(book => (
                  <div
                    key={book.id}
                    className="cursor-pointer group"
                    onClick={() => onSelectBook(book)}
                  >
                    <div className="aspect-[3/4] rounded-lg overflow-hidden bg-gradient-to-br from-gray-50 to-gray-100 flex items-center justify-center shadow-sm group-hover:shadow-md transition-shadow">
                      {book.coverImageUrl ? (
                        <img src={book.coverImageUrl} alt={book.title} className="w-full h-full object-contain" />
                      ) : (
                        <BookOpen className="w-8 h-8 text-gray-300" />
                      )}
                    </div>
                    <p className="text-xs font-medium mt-1.5 leading-snug line-clamp-2 text-gray-700 group-hover:text-indigo-600 transition-colors">{book.title}</p>
                    {book.author && <p className="text-xs text-gray-400 mt-0.5 truncate">{book.author}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ===== 購書驗證關卡 =====
function PurchaseVerification({
  book,
  onVerified,
  onBack,
}: {
  book: any;
  onVerified: () => void;
  onBack: () => void;
}) {
  const [step, setStep] = useState<"intro" | "quiz" | "success" | "suspended" | "locked">("intro");
  const [verifyBonusCredits, setVerifyBonusCredits] = useState<number>(0);
  const [verifyNewDailyBalance, setVerifyNewDailyBalance] = useState<number>(0);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [verificationId, setVerificationId] = useState<number | null>(null);
  const [quizData, setQuizData] = useState<{ question: string; page: number; options: string[]; optionLabels: string[]; purchaseUrl?: string | null } | null>(null);
  const [error, setError] = useState("");
  const [attemptsLeft, setAttemptsLeft] = useState<number>(3);
  const [suspendedUntil, setSuspendedUntil] = useState<Date | null>(null);
  const [lockedPurchaseUrl, setLockedPurchaseUrl] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [changeCount, setChangeCount] = useState<number>(0);
  const MAX_CHANGE_COUNT = 2;
  const [correctRoundCount, setCorrectRoundCount] = useState<number>(0);
  const REQUIRED_CORRECT = 2;

  // 快速通關密碼
  const [showBypass, setShowBypass] = useState(false);
  const [bypassInput, setBypassInput] = useState("");
  const [bypassError, setBypassError] = useState("");
  const bypassVerification = trpc.smartBookStudent.bypassVerification.useMutation({
    onSuccess: () => {
      onVerified();
    },
    onError: (err) => {
      setBypassError(err.message || "密碼錯誤，請再試一次");
    },
  });

  // 暫停倒數計時
  useEffect(() => {
    if (!suspendedUntil) return;
    const update = () => {
      const remaining = Math.max(0, Math.ceil((suspendedUntil.getTime() - Date.now()) / 1000));
      setCountdown(remaining);
      if (remaining <= 0) {
        setSuspendedUntil(null);
        setStep("quiz");
        setError("");
        setAttemptsLeft(3);
      }
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [suspendedUntil]);

  const getQuiz = trpc.smartBookStudent.getVerificationQuestion.useMutation({
    onSuccess: (data) => {
      setVerificationId(data.verificationId);
      setQuizData({ question: data.question, page: data.page, options: data.options || [], optionLabels: data.optionLabels || ["A","B","C","D"], purchaseUrl: data.purchaseUrl });
      // 換題後重置換題次數（新題目）
      if (data.changeCount !== undefined) setChangeCount(data.changeCount);
      // 保留已答對次數
      if (data.correctRoundCount !== undefined) setCorrectRoundCount(data.correctRoundCount);
      setStep("quiz");
    },
    onError: (err) => {
      // 換題次數超限時顯示提示
      toast.error(err.message);
    },
  });

  const submitAnswer = trpc.smartBookStudent.submitVerification.useMutation({
    onSuccess: (data: any) => {
      if (data.passed) {
        setCorrectRoundCount(REQUIRED_CORRECT);
        // 取得獎勵點數資訊（由 completeChapterVerification 或 submitVerification 回傳）
        if (data.bonusCredits) setVerifyBonusCredits(data.bonusCredits);
        if (data.newDailyBalance !== undefined) setVerifyNewDailyBalance(data.newDailyBalance);
        setStep("success");
        setTimeout(onVerified, 2500);
      } else if (data.needsNextQuestion) {
        // 答對了但還不夠次數，自動出下一題
        const newCount = data.correctRoundCount || 0;
        setCorrectRoundCount(newCount);
        setError("");
        setSelectedOption(null);
        setAttemptsLeft(3);
        setChangeCount(0);
        // 自動取得下一題（傳入舊 verificationId 讓後端能讀取 correctRoundCount）
        toast.success(`答對！（${newCount}/${REQUIRED_CORRECT}）請繼續作答第 ${newCount + 1} 題`);
        getQuiz.mutate({ bookId: data.bookId, verificationId: verificationId ?? undefined });
      } else if (data.locked) {
        setLockedPurchaseUrl(data.purchaseUrl || null);
        setStep("locked");
      } else if (data.suspended) {
        setSuspendedUntil(new Date(data.suspendedUntil));
        setStep("suspended");
      } else {
        const left = data.attemptsLeft ?? 0;
        setAttemptsLeft(left);
        setError(data.hint || "答案不正確，請再試一次。");
        setSelectedOption(null);
      }
    },
    onError: (err) => {
      setError(err.message);
    },
  });

  const showPurchaseLink = book.verificationMode === "purchase_link" || book.verificationMode === "both";
  const showAiQuiz = book.verificationMode === "ai_quiz" || book.verificationMode === "both";

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-lg max-w-md w-full overflow-hidden">
        {/* 書本封面 */}
        <div className="h-32 bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center relative">
          {book.coverImageUrl ? (
            <img src={book.coverImageUrl} alt={book.title} className="h-full w-full object-cover opacity-50" />
          ) : null}
          <div className="absolute inset-0 flex items-center justify-center">
            <BookOpen className="w-12 h-12 text-white opacity-80" />
          </div>
        </div>

        <div className="p-6">
          <h2 className="font-bold text-lg mb-1">{book.title}</h2>
          {book.author && <p className="text-sm text-gray-500 mb-4">{book.author}</p>}

          {step === "intro" && (
            <div className="space-y-4">
              <div className="bg-orange-50 border border-orange-200 rounded-lg p-4">
                <div className="flex items-start gap-3">
                  <Lock className="w-5 h-5 text-orange-500 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-medium text-sm text-orange-800">此書本需要購書驗證</p>
                    <p className="text-xs text-orange-600 mt-1">
                      為了確認您已購買此書，請完成以下驗證步驟。
                    </p>
                  </div>
                </div>
              </div>

              {showPurchaseLink && (
                <div>
                  <p className="text-sm font-medium text-gray-700 mb-2">尚未購書？</p>
                  {book.purchaseUrl ? (
                    <a
                      href={book.purchaseUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-2 w-full py-2.5 px-4 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors"
                    >
                      <ShoppingCart className="w-4 h-4" />
                      前往購書
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <div className="flex items-center justify-center gap-2 w-full py-2.5 px-4 bg-gray-100 text-gray-400 rounded-lg text-sm border border-dashed border-gray-300">
                      <ShoppingCart className="w-4 h-4" />
                      購書連結尚未設定（請聯絡老師）
                    </div>
                  )}
                </div>
              )}

              {showAiQuiz && (
                <div>
                  <p className="text-sm font-medium text-gray-700 mb-2">
                    {showPurchaseLink ? "已購書？進行驗證：" : "請完成驗證："}
                  </p>
                  <Button
                    className="w-full"
                    onClick={() => getQuiz.mutate({ bookId: book.id })}
                    disabled={getQuiz.isPending}
                  >
                    {getQuiz.isPending ? (
                      <><Loader2 className="w-4 h-4 animate-spin mr-2" />準備驗證題目...</>
                    ) : (
                      <><CheckCircle className="w-4 h-4 mr-2" />開始購書驗證</>
                    )}
                  </Button>
                </div>
              )}

              {/* 快速通關密碼區塊 */}
              {book.hasBypassPassword && (
                <div className="border-t border-gray-100 pt-4">
                  {!showBypass ? (
                    <button
                      onClick={() => setShowBypass(true)}
                      className="w-full text-xs text-gray-400 hover:text-gray-600 flex items-center justify-center gap-1 py-1"
                    >
                      <Zap className="w-3 h-3" />
                      有通關密碼?
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-xs text-gray-500 font-medium flex items-center gap-1">
                        <Zap className="w-3 h-3 text-yellow-500" />
                        輸入快速通關密碼
                      </p>
                      <div className="flex gap-2">
                        <input
                          type="password"
                          value={bypassInput}
                          onChange={e => { setBypassInput(e.target.value); setBypassError(""); }}
                          placeholder="輸入密碼..."
                          className="flex-1 text-sm border border-gray-200 rounded-lg px-3 py-2 outline-none focus:border-blue-400"
                          onKeyDown={e => e.key === 'Enter' && bypassInput.trim() && bypassVerification.mutate({ bookId: book.id, password: bypassInput.trim() })}
                        />
                        <Button
                          size="sm"
                          onClick={() => bypassVerification.mutate({ bookId: book.id, password: bypassInput.trim() })}
                          disabled={!bypassInput.trim() || bypassVerification.isPending}
                        >
                          {bypassVerification.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "確認"}
                        </Button>
                      </div>
                      {bypassError && <p className="text-xs text-red-500">{bypassError}</p>}
                    </div>
                  )}
                </div>
              )}

              <Button variant="ghost" className="w-full text-sm" onClick={onBack}>
                返回書本列表
              </Button>
            </div>
          )}

          {step === "quiz" && quizData && (
            <div className="space-y-4">
              {/* 驗證進度指示器 */}
              <div className="flex items-center justify-between">
                <span className="text-xs text-gray-500 font-medium">驗證進度</span>
                <div className="flex items-center gap-2">
                  {Array.from({ length: REQUIRED_CORRECT }).map((_, i) => (
                    <div key={i} className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold border-2 transition-all ${
                      i < correctRoundCount
                        ? 'bg-green-500 border-green-500 text-white'
                        : i === correctRoundCount
                        ? 'bg-blue-50 border-blue-400 text-blue-600'
                        : 'bg-gray-50 border-gray-200 text-gray-400'
                    }`}>
                      {i < correctRoundCount ? '✓' : i + 1}
                    </div>
                  ))}
                  <span className="text-sm font-semibold text-gray-700 ml-1">{correctRoundCount}/{REQUIRED_CORRECT}</span>
                </div>
              </div>

              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                <p className="text-xs text-blue-600 font-medium mb-2">
                  📖 請翻開書本找到相關內容回答以下問題：
                </p>
                <p className="text-sm font-medium text-gray-800 leading-relaxed">{quizData.question}</p>
              </div>

              {error && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-red-600">{error}</p>
                    {attemptsLeft > 0 && (
                      <p className="text-xs text-orange-600 mt-1 font-medium">
                        ⚠️ 還有 {attemptsLeft} 次機會，答錯 3 次將暫停 3 分鐘
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* ABCD 選項按鈕 */}
              {quizData.options && quizData.options.length > 0 ? (
                <div className="space-y-2">
                  {quizData.options.map((opt, idx) => {
                    const label = quizData.optionLabels?.[idx] || String.fromCharCode(65 + idx);
                    const isSelected = selectedOption === opt;
                    return (
                      <button
                        key={idx}
                        onClick={() => setSelectedOption(opt)}
                        className={`w-full text-left px-4 py-3 rounded-lg border-2 text-sm transition-all ${
                          isSelected
                            ? "border-blue-500 bg-blue-50 text-blue-800 font-medium"
                            : "border-gray-200 bg-white text-gray-700 hover:border-blue-300 hover:bg-blue-50"
                        }`}
                      >
                        <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold mr-2 ${
                          isSelected ? "bg-blue-500 text-white" : "bg-gray-100 text-gray-600"
                        }`}>{label}</span>
                        {opt}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <Input
                  value={selectedOption || ""}
                  onChange={e => setSelectedOption(e.target.value)}
                  placeholder="請輸入您的答案..."
                  className="text-sm"
                />
              )}

              <Button
                className="w-full text-sm"
                onClick={() => verificationId && selectedOption && submitAnswer.mutate({ verificationId, answer: selectedOption })}
                disabled={!selectedOption || submitAnswer.isPending || !verificationId}
              >
                {submitAnswer.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : "提交答案"}
              </Button>
            </div>
          )}

          {step === "suspended" && (
            <div className="text-center py-6 space-y-4">
              <div className="w-16 h-16 bg-orange-100 rounded-full flex items-center justify-center mx-auto">
                <span className="text-3xl">⏸️</span>
              </div>
              <div>
                <p className="font-bold text-lg text-orange-700">請先休息一下</p>
                <p className="text-sm text-gray-500 mt-1">連續答錯 3 次，請稍待後再試</p>
              </div>
              <div className="bg-orange-50 border border-orange-200 rounded-xl p-4">
                <p className="text-3xl font-mono font-bold text-orange-600">
                  {Math.floor(countdown / 60).toString().padStart(2, '0')}:{(countdown % 60).toString().padStart(2, '0')}
                </p>
                <p className="text-xs text-orange-500 mt-1">倒數計時，時間到自動恢復</p>
              </div>
              <p className="text-xs text-gray-400">💡 趁這段時間翻閱書本，找找答案吧！</p>
            </div>
          )}

          {step === "locked" && (
            <div className="text-center py-6 space-y-4">
              <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto">
                <Lock className="w-8 h-8 text-red-500" />
              </div>
              <div>
                <p className="font-bold text-lg text-red-700">今日驗證已鎖定</p>
                <p className="text-sm text-gray-500 mt-1">連續兩輪驗證失敗，請明天再來試試</p>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-left">
                <p className="text-sm font-medium text-amber-800 mb-2">💡 溫馨提醒</p>
                <p className="text-xs text-amber-700 leading-relaxed">
                  驗證題目來自書本內容，需要實際翻閱書本才能作答。
                  建議購買正版書籍，支持作者的辛勤創作！
                </p>
              </div>
              {lockedPurchaseUrl && (
                <a
                  href={lockedPurchaseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 w-full py-3 px-4 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors"
                >
                  <ShoppingCart className="w-4 h-4" />
                  前往購書
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <Button variant="ghost" className="w-full text-sm" onClick={onBack}>
                返回書本列表
              </Button>
            </div>
          )}

          {step === "success" && (
            <div className="text-center py-4 space-y-4">
              <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle className="w-10 h-10 text-green-500" />
              </div>
              <p className="font-bold text-lg text-green-700">驗證成功！🎉</p>
              {verifyBonusCredits > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 mx-2">
                  <p className="text-amber-700 font-semibold text-sm">🎁 獲得 {verifyBonusCredits} 點今日提問點數</p>
                  <p className="text-amber-600 text-xs mt-1">今日剩餘：{verifyNewDailyBalance} 點（每天午夜歸零）</p>
                </div>
              )}
              <p className="text-sm text-gray-500">正在進入書本...</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ===== 測驗模組元件 =====
type QuizQuestion = {
  id: number;
  chapterId: number;
  question: string;
  options: string[];
  correctIndex: number;
  hint?: string | null;
  sourceInfo?: string | null;
  quizMode?: string | null;
};

type QuizMode = 'select' | 'doing' | 'result';

export function BookQuizTab({ bookId, chapters }: { bookId: number; chapters: any[] }) {
  const [mode, setMode] = useState<QuizMode>('select');
  const [quizType, setQuizType] = useState<'chapter' | 'mock' | 'wrong'>('chapter');
  const [selectedChapterId, setSelectedChapterId] = useState<number | null>(null);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [userAnswers, setUserAnswers] = useState<(number | null)[]>([]);
  const [showResult, setShowResult] = useState(false);
  const [quizResult, setQuizResult] = useState<{ correctCount: number; totalCount: number; wrongCount: number; creditsDeducted?: number; creditsEarned?: number; deductSuccess?: boolean; todayTotalEarned?: number } | null>(null);
  const [showWrongBook, setShowWrongBook] = useState(false);
  const [showAwardAnim, setShowAwardAnim] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number>(10); // 每題倒數 10 秒
  const timerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);

  const mainChapters = chapters.filter((c: any) => !c.parentChapterId);

  const { data: quizStats, refetch: refetchQuizStats } = trpc.smartBookStudent.getBookQuizStats.useQuery({ bookId });
  const { data: wrongAnswers, refetch: refetchWrong } = trpc.smartBookStudent.getWrongAnswers.useQuery({ bookId, isLearned: false });
  const { data: learnedWrong } = trpc.smartBookStudent.getWrongAnswers.useQuery({ bookId, isLearned: true });

  const utils = trpc.useUtils();
  const [isLoadingChapter, setIsLoadingChapter] = useState(false);
  const [isLoadingMock, setIsLoadingMock] = useState(false);
  const [loadingMockDots, setLoadingMockDots] = useState('');
  const mockQsMutation = trpc.smartBookStudent.getMockExamQuestions.useQuery(
    { bookId, count: 20 },
    { enabled: false }
  );

  const deductOneQuestionMutation = trpc.smartBookStudent.deductOneQuestion.useMutation();

  const submitMutation = trpc.smartBookStudent.submitQuizAnswers.useMutation({
    onSuccess: (data) => {
      setQuizResult(data);
      setMode('result');
      refetchWrong();
      refetchQuizStats(); // 即時更新考試次數
      // 模擬考試且有賺到點時播放領獎動畫
      if (data.creditsEarned && data.creditsEarned > 0) {
        setShowAwardAnim(true);
        setTimeout(() => setShowAwardAnim(false), 3500);
      }
    },
    onError: () => toast.error('提交失敗，請稍後再試'),
  });

  const markLearnedMutation = trpc.smartBookStudent.markWrongAnswerLearned.useMutation({
    onSuccess: () => { refetchWrong(); toast.success('已標記為學會！'); },
  });

  const startChapterQuiz = async (chapterId: number) => {
    setSelectedChapterId(chapterId);
    setIsLoadingChapter(true);
    try {
      // 直接用 utils.fetch 傳入正確的 chapterId，完全繞過 React state 非同步問題
      const data = await utils.smartBookStudent.getChapterQuestions.fetch(
        { bookId, chapterId, count: 5 }
      );
      if (!data || data.length === 0) {
        toast.error('此章節尚無題目，請先在後台生成題目');
        return;
      }
      const qs = data.map((q: any) => ({ ...q, options: Array.isArray(q.options) ? q.options : JSON.parse(q.options as string) }));
      setQuestions(qs);
      setUserAnswers(new Array(qs.length).fill(null));
      setCurrentIdx(0);
      setQuizType('chapter');
      setMode('doing');
    } catch (err) {
      toast.error('載入題目失敗，請稍後再試');
    } finally {
      setIsLoadingChapter(false);
    }
  };

  const startMockExam = async () => {
    setIsLoadingMock(true);
    setLoadingMockDots('');
    // 動態點點動畫
    const dotsInterval = setInterval(() => {
      setLoadingMockDots(prev => prev.length >= 3 ? '' : prev + '.');
    }, 400);
    try {
      const result = await utils.smartBookStudent.getMockExamQuestions.fetch({ bookId, count: 20 });
      const rawQuestions = result?.questions ?? [];
      if (rawQuestions.length === 0) {
        toast.error('尚無題目，請先在後台生成題目');
        return;
      }
      const qs = rawQuestions.map((q: any) => ({ ...q, options: Array.isArray(q.options) ? q.options : JSON.parse(q.options as string) }));
      setQuestions(qs);
      setUserAnswers(new Array(qs.length).fill(null));
      setCurrentIdx(0);
      setQuizType('mock');
      setMode('doing');
    } catch (err) {
      toast.error('出題失敗，請稍後再試');
    } finally {
      clearInterval(dotsInterval);
      setIsLoadingMock(false);
      setLoadingMockDots('');
    }
  };

  const startWrongReview = () => {
    if (!wrongAnswers || wrongAnswers.length === 0) {
      toast('目前沒有錯題！');
      return;
    }
    const qs: QuizQuestion[] = wrongAnswers.map((wa: any) => ({
      id: wa.questionId,
      chapterId: wa.chapterId,
      question: wa.question,
      options: Array.isArray(wa.options) ? wa.options : JSON.parse(wa.options as string),
      correctIndex: wa.correctIndex,
      hint: wa.hint,
    }));
    setQuestions(qs);
    setUserAnswers(new Array(qs.length).fill(null));
    setCurrentIdx(0);
    setQuizType('wrong');
    setMode('doing');
  };
  const handleAnswer = (optIdx: number) => {
    // 點選選項時中斷朗讀
    window.speechSynthesis.cancel();

    // 如果是第一次選這題（原本為 null），才扣點；已選過換選不重複扣點
    const isFirstSelection = userAnswers[currentIdx] === null;
    const newAnswers = [...userAnswers];
    newAnswers[currentIdx] = optIdx;
    setUserAnswers(newAnswers);

    // 所有考題類型：第一次選這題時扣 1 點，並觸發金幣飛走動畫
    if (isFirstSelection) {
      const q = questions[currentIdx];
      if (q) {
        const deductType = quizType === 'mock' ? 'mock_exam_deduct' : 'chapter_quiz_deduct';
        deductOneQuestionMutation.mutate({ bookId, questionId: q.id, deductType });
        // 用 setTimeout 確保在 render 完成後才觸發金幣動畫
        setTimeout(() => emitDeductCredits(1), 0);
      }
      // 第一次選才自動跳下一題；換選不跳題
      setTimeout(() => {
        if (currentIdx < questions.length - 1) {
          setCurrentIdx(i => i + 1);
        }
      }, 600);
    }
  };

  // 每題倒數計時器：只有模擬考試才有倒數，章節考試（5 題）不需要
  React.useEffect(() => {
    if (mode !== 'doing' || quizType !== 'mock') return;
    setTimeLeft(10);
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 1) {
          clearInterval(timerRef.current!);
          timerRef.current = null;
          // 時間到：用 setTimeout 完全在 render 外處理扣點和跳題
          setTimeout(() => {
            // 若該題未作答，先扣點
            if (userAnswers[currentIdx] === null) {
              const q = questions[currentIdx];
              if (q) {
                const deductType = quizType === 'mock' ? 'mock_exam_deduct' : 'chapter_quiz_deduct';
                deductOneQuestionMutation.mutate({ bookId, questionId: q.id, deductType });
                emitDeductCredits(1);
              }
            }
            // 再跳下一題或交卷
            if (currentIdx < questions.length - 1) {
              setCurrentIdx(currentIdx + 1);
            } else {
              handleSubmit();
            }
          }, 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current!);
    };
  }, [currentIdx, mode]);

  const handleSubmit = () => {
    const answersPayload = questions.map((q, i) => ({
      questionId: q.id,
      chapterId: q.chapterId,
      question: q.question,
      options: q.options,
      correctIndex: q.correctIndex,
      userAnswer: userAnswers[i] ?? -1,
      hint: q.hint ?? undefined,
    }));
    submitMutation.mutate({
      bookId,
      chapterId: quizType === 'chapter' ? (selectedChapterId ?? undefined) : undefined,
      mode: quizType === 'wrong' ? 'chapter' : quizType,
      answers: answersPayload,
    });
  };

  // 錯題本檢視
  if (showWrongBook) {
    return (
      <div>
        <div className="flex items-center gap-2 mb-4">
          <button onClick={() => setShowWrongBook(false)} className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700">
            <ChevronLeft className="w-4 h-4" />
            返回
          </button>
          <h3 className="font-bold text-gray-800">錯題本</h3>
        </div>
        {(!wrongAnswers || wrongAnswers.length === 0) ? (
          <div className="text-center py-12 text-gray-400">
            <div className="text-4xl mb-3">✅</div>
            <p>目前沒有錯題，繼續保持！</p>
          </div>
        ) : (
          <div className="space-y-3">
            {wrongAnswers.map((wa: any) => {
              const opts = Array.isArray(wa.options) ? wa.options : JSON.parse(wa.options as string);
              return (
                <div key={wa.id} className="bg-white border rounded-xl p-4">
                  <p className="text-sm font-medium text-gray-800 mb-3">{wa.question}</p>
                  <div className="space-y-1.5 mb-3">
                    {opts.map((opt: string, i: number) => (
                      <div key={i} className={`text-xs px-3 py-1.5 rounded-lg ${
                        i === wa.correctIndex ? 'bg-green-100 text-green-700 font-medium' :
                        i === wa.userAnswer ? 'bg-red-100 text-red-600' : 'bg-gray-50 text-gray-600'
                      }`}>
                        {String.fromCharCode(65 + i)}. {stripOptionPrefix(opt)}
                        {i === wa.correctIndex && ' ✓'}
                        {i === wa.userAnswer && i !== wa.correctIndex && ' ✗'}
                      </div>
                    ))}
                  </div>
                  {wa.hint && <p className="text-xs text-blue-600 bg-blue-50 rounded-lg px-3 py-2 mb-3">💡 {wa.hint}</p>}
                  <button
                    onClick={() => markLearnedMutation.mutate({ id: wa.id })}
                    className="text-xs text-green-600 border border-green-300 rounded-lg px-3 py-1 hover:bg-green-50"
                  >
                    ✓ 已學會，移出錯題本
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // 測驗進行中
  if (mode === 'doing') {
    const q = questions[currentIdx];
    const answered = userAnswers[currentIdx] !== null;
    const answeredCount = userAnswers.filter(a => a !== null).length;
    return (
      <div>
        <div className="flex items-center justify-between mb-4">
          <button
            onClick={() => {
              setShowLeaveConfirm(true);
            }}
            className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700"
          >
            <ChevronLeft className="w-4 h-4" />
            離開測驗
          </button>
          {/* 模擬考試離開確認對話框 */}
          {showLeaveConfirm && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
              <div className="bg-white rounded-2xl shadow-xl p-6 mx-4 max-w-sm w-full">
                <div className="text-center mb-4">
                  <div className="text-4xl mb-2">⚠️</div>
                  <h3 className="text-base font-bold text-gray-800 mb-1">
                    {quizType === 'mock' ? '確定要離開模擬考試？' : '確定要離開測驗？'}
                  </h3>
                  <p className="text-sm text-gray-500">
                    {quizType === 'mock'
                      ? <>離開將<span className="text-red-500 font-semibold">不計贈點</span>，已扣點不會退還。</>
                      : <>已扣點不會退還，確定要離開？</>
                    }
                  </p>
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => setShowLeaveConfirm(false)}
                    className="flex-1 border rounded-xl py-2.5 text-sm text-gray-600 hover:bg-gray-50"
                  >繼續作答</button>
                  <button
                    onClick={() => { setShowLeaveConfirm(false); setMode('select'); refetchQuizStats(); }}
                    className="flex-1 bg-red-500 text-white rounded-xl py-2.5 text-sm hover:bg-red-600"
                  >確定離開</button>
                </div>
              </div>
            </div>
          )}
          <div className="flex items-center gap-3">
            {/* 倒數計時器：只有模擬考試才顯示 */}
            {quizType === 'mock' && (
              <div className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-bold ${
                timeLeft <= 10 ? 'bg-red-100 text-red-600 animate-pulse' : timeLeft <= 20 ? 'bg-orange-100 text-orange-600' : 'bg-gray-100 text-gray-600'
              }`}>
                <span>⏱</span>
                <span>{timeLeft}s</span>
              </div>
            )}
            <span className="text-sm text-gray-500">{currentIdx + 1} / {questions.length}</span>
          </div>
        </div>
        <div className="bg-white border rounded-xl p-5 mb-4">
          <p className="text-sm font-medium text-gray-800 leading-relaxed mb-4">{q.question}</p>
          <div className="space-y-2">
            {q.options.map((opt: string, i: number) => (
              <button
                key={i}
                onClick={() => handleAnswer(i)}
                className={`w-full text-left text-sm px-4 py-3 rounded-xl border transition-all ${
                  userAnswers[currentIdx] === i
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-gray-700 border-gray-200 hover:border-blue-300 hover:bg-blue-50'
                }`}
              >
                <span className="font-medium mr-2">{String.fromCharCode(65 + i)}.</span>{stripOptionPrefix(opt)}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between">
          <div className="flex gap-2">
            {currentIdx > 0 && (
              <button onClick={() => setCurrentIdx(i => i - 1)} className="text-sm text-gray-500 border rounded-lg px-3 py-1.5 hover:bg-gray-50">← 上一題</button>
            )}
            {currentIdx < questions.length - 1 && (
              <button onClick={() => setCurrentIdx(i => i + 1)} className="text-sm text-blue-600 border border-blue-300 rounded-lg px-3 py-1.5 hover:bg-blue-50">下一題 →</button>
            )}
          </div>
          {answeredCount === questions.length && (
            <button
              onClick={handleSubmit}
              disabled={submitMutation.isPending}
              className="bg-blue-600 text-white text-sm px-5 py-2 rounded-xl hover:bg-blue-700 disabled:opacity-50"
            >
              {submitMutation.isPending ? '提交中...' : '提交答案'}
            </button>
          )}
        </div>
        <div className="mt-3">
          <div className="flex gap-1 flex-wrap">
            {questions.map((_: any, i: number) => (
              <button
                key={i}
                onClick={() => setCurrentIdx(i)}
                className={`w-7 h-7 text-xs rounded-lg border ${
                  i === currentIdx ? 'bg-blue-600 text-white border-blue-600' :
                  userAnswers[i] !== null ? 'bg-green-100 text-green-700 border-green-300' :
                  'bg-white text-gray-500 border-gray-200'
                }`}
              >{i + 1}</button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // 結果頁
  if (mode === 'result' && quizResult) {
    const pct = Math.round((quizResult.correctCount / quizResult.totalCount) * 100);
    const netCredits = (quizResult.creditsEarned ?? 0) - (quizResult.creditsDeducted ?? 0);
    const isMock = quizType === 'mock';
    const earned = quizResult.creditsEarned ?? 0;
    const todayTotal = quizResult.todayTotalEarned ?? 0;
    return (
      <div className="relative">
        {/* 領獎動畫滞層 */}
        {showAwardAnim && (
          <div className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center">
            <div className="text-center">
              {/* 煙火大字 */}
              <div style={{
                fontSize: '80px',
                animation: 'awardBounce 0.6s ease-out',
                display: 'block',
              }}>🏆</div>
              <div style={{
                fontSize: '32px',
                fontWeight: 'bold',
                color: '#16a34a',
                textShadow: '0 2px 8px rgba(0,0,0,0.3)',
                animation: 'awardFadeUp 0.8s ease-out 0.3s both',
                background: 'rgba(255,255,255,0.95)',
                borderRadius: '16px',
                padding: '12px 28px',
                marginTop: '12px',
                boxShadow: '0 8px 32px rgba(0,0,0,0.15)',
              }}>+{earned} 點入車！</div>
              <div style={{
                fontSize: '16px',
                color: '#374151',
                background: 'rgba(255,255,255,0.9)',
                borderRadius: '12px',
                padding: '8px 20px',
                marginTop: '8px',
                animation: 'awardFadeUp 0.8s ease-out 0.6s both',
              }}>今日已累計賺取 {todayTotal} / 100 點</div>
            </div>
          </div>
        )}
        <style>{`
          @keyframes awardBounce {
            0% { transform: scale(0) rotate(-20deg); opacity: 0; }
            60% { transform: scale(1.3) rotate(5deg); opacity: 1; }
            100% { transform: scale(1) rotate(0deg); opacity: 1; }
          }
          @keyframes awardFadeUp {
            0% { transform: translateY(20px); opacity: 0; }
            100% { transform: translateY(0); opacity: 1; }
          }
        `}</style>
        {/* 頂部按鈕列 */}
        <div className="flex gap-3 mb-4">
          <button onClick={() => { setMode('select'); refetchQuizStats(); }} className="flex-1 border rounded-xl py-2.5 text-sm text-gray-600 hover:bg-gray-50">返回列表</button>
          <button
            onClick={() => {
              setUserAnswers(new Array(questions.length).fill(null));
              setCurrentIdx(0);
              setMode('doing');
            }}
            className="flex-1 bg-blue-600 text-white rounded-xl py-2.5 text-sm hover:bg-blue-700"
          >再做一次</button>
        </div>
        <div className="text-center py-6">
          <div className="text-5xl mb-3">{pct >= 80 ? '🎉' : pct >= 60 ? '👍' : '📚'}</div>
          <h3 className="text-xl font-bold text-gray-800 mb-1">
            {pct >= 80 ? '太棒了！' : pct >= 60 ? '不错喔！' : '繼續加油！'}
          </h3>
          <p className="text-gray-500 text-sm mb-3">答對 {quizResult.correctCount} / {quizResult.totalCount} 題（{pct}%）</p>

          {/* 模擬考試點數結算卡片 */}
          {isMock && (
            <div className="mx-auto max-w-xs mb-4">
              {quizResult.totalCount < 20 && (
                <div className="bg-orange-50 border border-orange-300 rounded-xl px-4 py-3 mb-3 text-center">
                  <p className="text-sm text-orange-600 font-semibold">⚠️ 本次未完成全部題目，不計贈點</p>
                  <p className="text-xs text-orange-400 mt-0.5">需作答完 20 題才會給予答對獎勵</p>
                </div>
              )}
              <div className={`rounded-2xl border-2 px-5 py-4 ${
                netCredits >= 0 ? 'border-green-300 bg-green-50' : 'border-red-200 bg-red-50'
              }`}>
                <p className="text-xs text-gray-500 mb-2 font-medium">🎯 本次模擬考試點數</p>
                <div className="flex items-center justify-center gap-4 text-sm mb-2">
                  <div className="text-center">
                    <p className="text-xs text-gray-400">入場費</p>
                    <p className="text-red-500 font-bold text-lg">−{quizResult.creditsDeducted ?? 0}</p>
                  </div>
                  <div className="text-gray-300 text-xl">+</div>
                  <div className="text-center">
                    <p className="text-xs text-gray-400">答對獎勵</p>
                    <p className="text-green-600 font-bold text-lg">+{earned}</p>
                  </div>
                  <div className="text-gray-300 text-xl">=</div>
                  <div className="text-center">
                    <p className="text-xs text-gray-400">對沖</p>
                    <p className={`font-bold text-xl ${netCredits >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                      {netCredits >= 0 ? '+' : ''}{netCredits}
                    </p>
                  </div>
                </div>
                {quizResult.deductSuccess === false ? (
                  <p className="text-xs text-orange-500 text-center">點數不足，未扣點</p>
                ) : (
                  <div className="mt-2 pt-2 border-t border-gray-200">
                    <p className="text-xs text-center text-gray-500">
                      今日已累計賺取 
                      <span className="font-bold text-orange-500">{todayTotal}</span>
                       / 100 點
                      {todayTotal >= 100 && <span className="text-green-600 ml-1">🌟 今日已達上限！</span>}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 章節考題點數資訊 */}
          {!isMock && (quizResult.creditsDeducted ?? 0) > 0 && (
            <div className="inline-flex items-center gap-2 bg-gray-50 border rounded-xl px-4 py-2 mb-3 text-sm">
              <span className="text-red-500">−{quizResult.creditsDeducted} 點</span>
              <span className="text-gray-400">| 章節精選考題</span>
            </div>
          )}

          {quizResult.wrongCount > 0 && (
            <p className="text-sm text-orange-600 bg-orange-50 rounded-xl px-4 py-2 inline-block mb-4">
              {quizResult.wrongCount} 題已加入錯題本
            </p>
          )}
        </div>
        <div className="space-y-3 mb-6">
          {questions.map((q: QuizQuestion, i: number) => {
            const ua = userAnswers[i] ?? -1;
            const isCorrect = ua === q.correctIndex;
            return (
              <div key={q.id} className={`border rounded-xl p-4 ${ isCorrect ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50' }`}>
                <div className="flex items-start gap-2 mb-2">
                  <span className={`text-sm font-bold shrink-0 ${ isCorrect ? 'text-green-600' : 'text-red-500' }`}>{isCorrect ? '✓' : '✗'}</span>
                  <p className="text-sm text-gray-800">{q.question}</p>
                </div>
                <div className="ml-5 space-y-1">
                  {!isCorrect && (
                    <p className="text-xs text-red-600">你的答案：{String.fromCharCode(65 + ua)}. {ua >= 0 ? stripOptionPrefix(q.options[ua]) : '未作答'}</p>
                  )}
                  <p className="text-xs text-green-700 font-medium">正確答案：{String.fromCharCode(65 + q.correctIndex)}. {stripOptionPrefix(q.options[q.correctIndex])}</p>
                  {q.hint && <p className="text-xs text-blue-600 bg-blue-50 rounded px-2 py-1">💡 {q.hint}</p>}
                  {q.sourceInfo && <p className="text-xs text-purple-600 bg-purple-50 rounded px-2 py-1">📌 原題來源：{q.sourceInfo}</p>}
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex gap-3">
          <button onClick={() => { setMode('select'); refetchQuizStats(); }} className="flex-1 border rounded-xl py-2.5 text-sm text-gray-600 hover:bg-gray-50">返回列表</button>
          <button
            onClick={() => {
              setUserAnswers(new Array(questions.length).fill(null));
              setCurrentIdx(0);
              setMode('doing');
            }}
            className="flex-1 bg-blue-600 text-white rounded-xl py-2.5 text-sm hover:bg-blue-700"
          >再做一次</button>
        </div>
      </div>
    );
  }

  // 選擇頁（預設）
  return (
    <div className="space-y-4">
      {/* 積分規則說明面板 */}
      <div className="bg-blue-50 border border-blue-200 rounded-xl p-3">
        <p className="text-xs font-semibold text-blue-700 mb-1.5">🎯 精選考題規則</p>
        <div className="space-y-1 text-xs text-blue-600">
          <div className="flex items-start gap-1.5">
            <span className="font-bold shrink-0">模擬考試：</span>
            <span>每題扣 <strong>1 點</strong>，答對 <strong>+2 點</strong>；<strong>20 題全部作答完畢才有贈點</strong>，中途離開不計分；<strong>每題 10 秒倒數</strong>，時間到自動跳題</span>
          </div>
          <div className="flex items-start gap-1.5">
            <span className="font-bold shrink-0">章節精選：</span>
            <span>每題扣 <strong>1 點</strong>（5 題 = -5 點），答對不賺點</span>
          </div>
          <div className="flex items-start gap-1.5">
            <span className="font-bold shrink-0">每日上限：</span>
            <span>每日最多賺取 <strong>100 點</strong>，零點後重置</span>
          </div>
        </div>
      </div>
      {/* 統計卡片 */}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-blue-50 border border-blue-100 rounded-xl p-3 text-center">
          <p className="text-2xl font-bold text-blue-600">{quizStats?.totalQuestions ?? 0}</p>
          <p className="text-xs text-gray-500 mt-0.5">題庫總題數</p>
        </div>
        <div className="bg-orange-50 border border-orange-100 rounded-xl p-3 text-center">
          <p className="text-2xl font-bold text-orange-500">{quizStats?.wrongCount ?? 0}</p>
          <p className="text-xs text-gray-500 mt-0.5">錯題待複習</p>
        </div>
      </div>

      {/* 模擬考試 */}
      <div className="bg-white border rounded-xl p-4">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="font-semibold text-gray-800 text-sm">
              🎯 模擬考試
              {(quizStats?.mockAttempts ?? 0) > 0 && (
                <span className="ml-2 text-xs text-red-500 font-semibold">已考 {quizStats?.mockAttempts} 次</span>
              )}
            </h4>
            <p className="text-xs text-gray-400 mt-0.5">
              {quizStats?.totalQuestions
                ? `題庫共 ${quizStats.totalQuestions} 題，每次隨機取 20 題`
                : '從全書隨機抄 20 題'}
            </p>
          </div>
          <button
            onClick={startMockExam}
            disabled={isLoadingMock}
            className="bg-blue-600 text-white text-sm px-4 py-2 rounded-xl hover:bg-blue-700 disabled:opacity-70 flex items-center gap-2 min-w-[72px] justify-center"
          >
            {isLoadingMock ? (
              <><Loader2 className="w-4 h-4 animate-spin" />出題中</>
            ) : '開始'}
          </button>
        </div>
        {/* 每日賺點上限提示 */}
        {(quizStats?.todayEarned ?? 0) >= 100 && !isLoadingMock && (
          <div className="mt-2 flex items-center gap-1.5 bg-orange-50 border border-orange-200 rounded-lg px-3 py-2">
            <span className="text-orange-500 text-sm">🔔</span>
            <p className="text-xs text-orange-600">今日已達賺點上限，仍可繼續練習但不計贈點</p>
          </div>
        )}
        {/* 出題中進度提示 */}
        {isLoadingMock && (
          <div className="mt-3 pt-3 border-t border-blue-100">
            <div className="flex items-center gap-2">
              <div className="flex gap-1">
                {[0,1,2].map(i => (
                  <div
                    key={i}
                    className="w-2 h-2 rounded-full bg-blue-400"
                    style={{ animation: `thinkingBounce 1.2s ease-in-out ${i * 0.2}s infinite` }}
                  />
                ))}
              </div>
              <p className="text-xs text-blue-600 font-medium">
                AI 正在為您精心出題{loadingMockDots}
              </p>
            </div>
            <p className="text-xs text-gray-400 mt-1">這可能需要 10~30 秒，請耐心等候</p>
          </div>
        )}
      </div>

      {/* 錯題本 */}
      <div className="bg-white border rounded-xl p-4">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="font-semibold text-gray-800 text-sm">📕 錯題本複習</h4>
            <p className="text-xs text-gray-400 mt-0.5">
              {quizStats?.wrongCount ? `${quizStats.wrongCount} 題待複習` : '目前沒有錯題'}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setShowWrongBook(true)}
              className="text-sm text-gray-500 border rounded-xl px-3 py-2 hover:bg-gray-50"
            >查看</button>
            <button
              onClick={startWrongReview}
              disabled={!quizStats?.wrongCount}
              className="bg-orange-500 text-white text-sm px-4 py-2 rounded-xl hover:bg-orange-600 disabled:opacity-40"
            >練習</button>
          </div>
        </div>
      </div>

      {/* 章節精選 */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h4 className="font-semibold text-gray-700 text-sm">📚 章節精選</h4>
          <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">每次隨機取 5 題</span>
        </div>
        <div className="space-y-2">
          {mainChapters.map((ch: any) => {
            const count = quizStats?.totalByChapter?.[ch.id] ?? 0;
            return (
              <div key={ch.id} className="bg-white border rounded-xl p-3 flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-gray-800">{ch.title}</p>
                  {count > 0 ? (
                    <p className="text-xs text-green-600">
                      題庫共 {count} 題，隨機取 5 題{(quizStats?.attemptsByChapter?.[ch.id] ?? 0) > 0 ? <span className="text-red-500 font-semibold">・已考 {quizStats?.attemptsByChapter?.[ch.id]} 次</span> : ''}
                    </p>
                  ) : (
                    <p className="text-xs text-gray-400">尚無題目</p>
                  )}
                </div>
                <button
                  onClick={() => startChapterQuiz(ch.id)}
                  disabled={count === 0 || (isLoadingChapter && selectedChapterId === ch.id)}
                  className="text-sm text-blue-600 border border-blue-300 rounded-xl px-3 py-1.5 hover:bg-blue-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1"
                >
                  {isLoadingChapter && selectedChapterId === ch.id ? (
                    <><span className="w-3 h-3 border-2 border-blue-400 border-t-transparent rounded-full animate-spin inline-block"></span>載入中</>
                  ) : '開始'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ===== QA 問答集元件 =====
// 高亮文字中的關鍵字
export function highlightText(text: string, keyword: string): React.ReactNode {
  if (!keyword.trim()) return text;
  const parts = text.split(new RegExp(`(${keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'));
  return parts.map((part, i) =>
    part.toLowerCase() === keyword.toLowerCase()
      ? <mark key={i} className="bg-yellow-200 text-yellow-900 rounded px-0.5">{part}</mark>
      : part
  );
}

export function BookQATab({ bookId, qaData, isLoading, onCreditsChange }: {
  bookId: number;
  qaData?: { chapters: any[]; qaList: any[]; viewedQAIds?: number[] };
  isLoading: boolean;
  onCreditsChange?: () => void;
}) {
  const [expandedQA, setExpandedQA] = useState<number | null>(null);
  const [expandedChapter, setExpandedChapter] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [inputValue, setInputValue] = useState('');
  const isComposingRef = React.useRef(false);
  const debounceTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [viewedQAIds, setViewedQAIds] = useState<Set<number>>(new Set(qaData?.viewedQAIds ?? []));
  const [deductingQAId, setDeductingQAId] = useState<number | null>(null);
  const [lastDeductMsg, setLastDeductMsg] = useState<string | null>(null);

  // 同步 viewedQAIds（當 qaData 更新時）
  React.useEffect(() => {
    if (qaData?.viewedQAIds) {
      setViewedQAIds(new Set(qaData.viewedQAIds));
    }
  }, [qaData?.viewedQAIds]);

  const viewQAMutation = trpc.smartBookStudent.viewQA.useMutation({
    onSuccess: (data, variables) => {
      if (!data.alreadyViewed && data.creditsDeducted > 0) {
        setViewedQAIds(prev => new Set([...prev, variables.qaId]));
        setLastDeductMsg(`-${data.creditsDeducted} 點`);
        setTimeout(() => setLastDeductMsg(null), 2000);
        // 觸發 Navbar 金幣動畫 + 即時更新點數
        emitDeductCredits(data.creditsDeducted);
        onCreditsChange?.();
      }
      setDeductingQAId(null);
    },
    onError: () => setDeductingQAId(null),
  });

  const handleExpandQA = (qaId: number) => {
    const isOpening = expandedQA !== qaId;
    setExpandedQA(isOpening ? qaId : null);
    // 展開時若未查看過，呼叫 viewQA 扣點
    if (isOpening && !viewedQAIds.has(qaId)) {
      setDeductingQAId(qaId);
      viewQAMutation.mutate({ bookId, qaId });
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1,2,3].map(i => (
          <div key={i} className="bg-white rounded-xl p-4 border animate-pulse">
            <div className="h-4 bg-gray-200 rounded w-3/4 mb-2" />
            <div className="h-3 bg-gray-100 rounded w-1/2" />
          </div>
        ))}
      </div>
    );
  }

  if (!qaData || qaData.qaList.length === 0) {
    return (
      <div className="text-center py-16 text-gray-400">
        <div className="text-5xl mb-3">💬</div>
        <p className="text-base font-medium">尚無 QA 問答集</p>
        <p className="text-sm mt-1">老師尚未新增問答集</p>
      </div>
    );
  }

  const mainChapters = qaData.chapters.filter((c: any) => !c.parentChapterId);
  const trimmed = searchQuery.trim().toLowerCase();

  const handleSearchInput = (val: string) => {
    setInputValue(val);
    if (isComposingRef.current) return; // 組字中不觸發搜尋
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => setSearchQuery(val), 300);
  };

  // 搜尋模式：直接列出所有符合的 QA
  if (trimmed) {
    const matched = qaData.qaList.filter((q: any) =>
      q.question.toLowerCase().includes(trimmed) || q.answer.toLowerCase().includes(trimmed)
    );
    return (
      <div>
        <div className="relative mb-4">
          <input
            type="text"
            placeholder="搜尋問題或答案..."
            value={inputValue}
            onChange={e => handleSearchInput(e.target.value)}
            onCompositionStart={() => { isComposingRef.current = true; }}
            onCompositionEnd={e => {
              isComposingRef.current = false;
              const val = (e.target as HTMLInputElement).value;
              if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
              setSearchQuery(val);
            }}
            className="w-full border rounded-xl px-4 py-2.5 text-sm pr-10 focus:outline-none focus:ring-2 focus:ring-blue-300"
          />
          <button onClick={() => { setSearchQuery(''); setInputValue(''); }} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
            <X className="w-4 h-4" />
          </button>
        </div>
        {matched.length === 0 ? (
          <div className="text-center py-10 text-gray-400 text-sm">找不到相關問答</div>
        ) : (
          <div className="space-y-2">
            {matched.map((qa: any) => (
              <div key={qa.id} className="bg-white border rounded-xl px-4 py-3">
                <button className="w-full text-left" onClick={() => setExpandedQA(expandedQA === qa.id ? null : qa.id)}>
                  <div className="flex items-start gap-2">
                    <span className="text-blue-500 font-bold text-sm shrink-0 mt-0.5">Q</span>
                    <p className="text-sm text-gray-800 font-medium">{highlightText(qa.question, trimmed)}</p>
                  </div>
                </button>
                {expandedQA === qa.id && (
                  <div className="mt-2 ml-5 flex items-start gap-2">
                    <span className="text-blue-500 font-bold text-sm shrink-0">A</span>
                    <div className="text-sm text-gray-600 leading-relaxed prose prose-sm max-w-none">
                      <ReactMarkdown>{qa.answer}</ReactMarkdown>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* 積分規則說明面板 */}
      <div className="bg-orange-50 border border-orange-200 rounded-xl p-3 flex items-start gap-2">
        <span className="text-orange-500 text-lg shrink-0">💬</span>
        <div className="text-xs text-orange-700">
          <p className="font-semibold mb-1">精選簡答規則</p>
          <p>每次展開答案扣 <strong>1 點</strong>，同一題已查看過不再扣點。</p>
        </div>
        {lastDeductMsg && (
          <span className="ml-auto text-xs font-bold text-red-500 bg-red-50 rounded-full px-2 py-0.5 animate-bounce">{lastDeductMsg}</span>
        )}
      </div>
      <div className="relative">
        <input
          type="text"
          placeholder="搜尋問題或答案..."
          value={inputValue}
          onChange={e => handleSearchInput(e.target.value)}
          onCompositionStart={() => { isComposingRef.current = true; }}
          onCompositionEnd={e => {
            isComposingRef.current = false;
            const val = (e.target as HTMLInputElement).value;
            if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
            setSearchQuery(val);
          }}
          className="w-full border rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
        />
      </div>
      {mainChapters.map((chapter: any, chapterIdx: number) => {
        const chapterQAs = qaData.qaList.filter((q: any) => q.chapterId === chapter.id);
        const subChapterIds = qaData.chapters.filter((c: any) => c.parentChapterId === chapter.id).map((c: any) => c.id);
        const allRelatedQAs = [...chapterQAs, ...qaData.qaList.filter((q: any) => subChapterIds.includes(q.chapterId))];
        if (allRelatedQAs.length === 0) return null;
        return (
          <div key={chapter.id} className="bg-white border rounded-xl overflow-hidden">
            <button
              className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-gray-50"
              onClick={() => setExpandedChapter(expandedChapter === chapter.id ? null : chapter.id)}
            >
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-orange-500">{chapterIdx + 1}</span>
                <span className="font-medium text-sm text-gray-800">{chapter.title}</span>
                <span className="text-xs text-gray-400 bg-gray-100 rounded-full px-2 py-0.5">{allRelatedQAs.length} 題</span>
              </div>
              <ChevronRight className={`w-4 h-4 text-gray-400 transition-transform ${expandedChapter === chapter.id ? 'rotate-90' : ''}`} />
            </button>
            {expandedChapter === chapter.id && (
              <div className="border-t divide-y">
                {allRelatedQAs.map((qa: any) => (
                  <div key={qa.id} className="px-4 py-3">
                    <button
                      className="w-full text-left"
                      onClick={() => handleExpandQA(qa.id)}
                    >
                      <div className="flex items-start gap-2">
                        <span className="text-blue-500 font-bold text-sm shrink-0 mt-0.5">Q</span>
                        <p className="text-sm text-gray-800 font-medium">{qa.question}</p>
                        {viewedQAIds.has(qa.id) ? (
                          <span className="ml-auto text-xs text-green-500 bg-green-50 rounded-full px-1.5 py-0.5 shrink-0">✓ 已看</span>
                        ) : (
                          <span className="ml-auto text-xs text-orange-400 bg-orange-50 rounded-full px-1.5 py-0.5 shrink-0">{deductingQAId === qa.id ? '...' : '-1點'}</span>
                        )}
                      </div>
                    </button>
                    {expandedQA === qa.id && (
                      <div className="mt-2 ml-5 flex items-start gap-2">
                        <span className="text-blue-500 font-bold text-sm shrink-0">A</span>
                        <div className="text-sm text-gray-600 leading-relaxed prose prose-sm max-w-none">
                          <ReactMarkdown>{qa.answer}</ReactMarkdown>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ===== 精選簡答（含歷屆考題簡答）包裝元件 =====
// ===== 歷屆考題簡答隨機練習模式 =====
export function EssayPracticeMode({ bookId, questions }: { bookId: number; questions: any[] }) {
  const [usedIds, setUsedIds] = useState<number[]>([]);
  const [currentQ, setCurrentQ] = useState<any | null>(null);
  const [answer, setAnswer] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [showNote, setShowNote] = useState(false);
  const [noteSaved, setNoteSaved] = useState(false);
  const [started, setStarted] = useState(false);

  const submitAnswer = trpc.examSetStudent.submitAnswer.useMutation({
    onSuccess: (data) => { setFeedback(data.feedback); setIsSubmitting(false); },
    onError: (e) => { setIsSubmitting(false); toast.error(e.message); },
  });

  const addWrong = trpc.examSetStudent.addToWrongBook.useMutation({
    onSuccess: () => toast.success('已加入錯題本'),
    onError: () => toast.error('加入失敗'),
  });

  const saveNote = trpc.examSetStudent.saveNote.useMutation({
    onSuccess: () => { setNoteSaved(true); toast.success('筆記已儲存'); },
    onError: () => toast.error('儲存失敗'),
  });

  const pickNext = () => {
    const remaining = questions.filter(q => !usedIds.includes(q.id));
    if (remaining.length === 0) {
      setCurrentQ(null);
      return;
    }
    const next = remaining[Math.floor(Math.random() * remaining.length)];
    setCurrentQ(next);
    setUsedIds(prev => [...prev, next.id]);
    setAnswer('');
    setFeedback(null);
    setNoteText('');
    setShowNote(false);
    setNoteSaved(false);
  };

  if (!started) {
    return (
      <div className="text-center py-12 space-y-4">
        <div className="text-5xl">📝</div>
        <p className="text-base font-semibold text-gray-800">歷屆考題簡答練習</p>
        <p className="text-sm text-gray-500">共 {questions.length} 道簡答題，每次隨機出一題<br/>作答後立即 AI 批改，可收藏筆記或加入錯題本</p>
        <Button onClick={() => { setStarted(true); pickNext(); }} className="px-8">
          開始練習
        </Button>
      </div>
    );
  }

  if (!currentQ) {
    return (
      <div className="text-center py-12 space-y-4">
        <div className="text-5xl">🎉</div>
        <p className="text-base font-semibold text-gray-800">本輪已完成！</p>
        <p className="text-sm text-gray-500">已練習 {usedIds.length} 道題目</p>
        <Button onClick={() => { setUsedIds([]); setStarted(false); }} variant="outline">
          重新開始
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 進度列 */}
      <div className="flex items-center justify-between text-xs text-gray-500 bg-white rounded-xl px-4 py-2 border">
        <span>已練習 <strong className="text-blue-600">{usedIds.length}</strong> 題</span>
        <span>剩餘 <strong className="text-orange-500">{questions.length - usedIds.length}</strong> 題未練習</span>
        <button onClick={() => { setStarted(false); setUsedIds([]); }} className="text-gray-400 hover:text-gray-600 text-xs">結束練習</button>
      </div>

      {/* 題目卡片 */}
      <div className="bg-white border rounded-xl p-4 space-y-3">
        {/* 題目標籤 */}
        <div className="flex items-center gap-2 flex-wrap">
          {currentQ.sourceYear && <span className="text-xs text-gray-500 bg-gray-100 rounded-full px-2 py-0.5">{currentQ.sourceYear}</span>}
          {currentQ.sourceExam && <span className="text-xs text-gray-500 bg-gray-100 rounded-full px-2 py-0.5 max-w-[220px] truncate">{currentQ.sourceExam}</span>}
          {currentQ.examSetTitle && <span className="text-xs text-blue-600 bg-blue-50 rounded-full px-2 py-0.5">{currentQ.examSetTitle}</span>}
        </div>

        {/* 題目文字 */}
        <p className="text-sm text-gray-800 leading-relaxed whitespace-pre-wrap">{currentQ.questionText}</p>
        {currentQ.referencePages && (
          <p className="text-xs text-orange-600 bg-orange-50 rounded px-2 py-1">📖 參考頁碼：{currentQ.referencePages}</p>
        )}

        {/* 作答區 or 批改結果 */}
        {!feedback ? (
          <div className="space-y-2 pt-2 border-t">
            <textarea
              className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 resize-none"
              rows={5}
              placeholder="請輸入你的答案..."
              value={answer}
              onChange={e => setAnswer(e.target.value)}
            />
            <Button
              className="w-full"
              disabled={isSubmitting || !answer.trim()}
              onClick={() => {
                setIsSubmitting(true);
                submitAnswer.mutate({ questionId: currentQ.id, userAnswer: answer });
              }}
            >
              {isSubmitting ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />AI 批改中…</> : '提交答案 → AI 批改'}
            </Button>
          </div>
        ) : (
          <div className="space-y-3 pt-2 border-t">
            {/* AI 批改結果 */}
            <div className="bg-blue-50 rounded-xl p-3 border border-blue-100">
              <p className="text-xs font-semibold text-blue-700 mb-2">🤖 AI 批改結果</p>
              <div className="text-sm text-gray-700 prose prose-sm max-w-none">
                <ReactMarkdown>{feedback}</ReactMarkdown>
              </div>
            </div>

            {/* 標準答案 */}
            {currentQ.hasAnswer && currentQ.answerText && (
              <div className="bg-green-50 rounded-xl p-3 border border-green-100">
                <p className="text-xs font-semibold text-green-700 mb-1">✅ 標準答案</p>
                <p className="text-sm text-gray-700 whitespace-pre-wrap">{currentQ.answerText}</p>
              </div>
            )}

            {/* 你的答案 */}
            <div className="bg-gray-50 rounded-xl p-3 border">
              <p className="text-xs font-semibold text-gray-500 mb-1">📄 你的答案</p>
              <p className="text-sm text-gray-700 whitespace-pre-wrap">{answer}</p>
            </div>

            {/* 操作按鈕 */}
            <div className="flex gap-2 flex-wrap">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowNote(!showNote)}
                className="flex items-center gap-1"
              >
                <Bookmark className="w-3.5 h-3.5" />
                {showNote ? '收起筆記' : '收藏筆記'}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="flex items-center gap-1 text-red-500 border-red-200 hover:bg-red-50"
                onClick={() => addWrong.mutate({ questionId: currentQ.id })}
                disabled={addWrong.isPending}
              >
                <BookmarkCheck className="w-3.5 h-3.5" />
                加入錯題本
              </Button>
              <Button
                size="sm"
                className="ml-auto"
                onClick={pickNext}
              >
                下一題 →
              </Button>
            </div>

            {/* 筆記區 */}
            {showNote && (
              <div className="space-y-2">
                <textarea
                  className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 resize-none"
                  rows={3}
                  placeholder="寫下你的筆記..."
                  value={noteText}
                  onChange={e => { setNoteText(e.target.value); setNoteSaved(false); }}
                />
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!noteText.trim() || noteSaved || saveNote.isPending}
                  onClick={() => saveNote.mutate({ questionId: currentQ.id, noteText })}
                >
                  {noteSaved ? '✓ 已儲存' : saveNote.isPending ? '儲存中…' : '儲存筆記'}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function BookQATabWithEssay({
  bookId, qaData, isLoading, onCreditsChange, essayQuestions, essayLoading
}: {
  bookId: number;
  qaData?: { chapters: any[]; qaList: any[]; viewedQAIds?: number[] };
  isLoading: boolean;
  onCreditsChange?: () => void;
  essayQuestions: any[];
  essayLoading: boolean;
}) {
  const [qaSubTab, setQaSubTab] = useState<'lecture' | 'exam'>('lecture');

  return (
    <div className="space-y-3">
      {/* 子 Tab 切換 */}
      <div className="flex border-b border-gray-200 bg-white rounded-t-xl overflow-hidden">
        <button
          onClick={() => setQaSubTab('lecture')}
          className={`flex-1 py-3 text-sm font-medium transition-colors ${
            qaSubTab === 'lecture'
              ? 'bg-orange-50 text-orange-700 border-b-2 border-orange-500'
              : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          📚 講義精選問答（模擬練習）
        </button>
        <button
          onClick={() => setQaSubTab('exam')}
          className={`flex-1 py-3 text-sm font-medium transition-colors ${
            qaSubTab === 'exam'
              ? 'bg-blue-50 text-blue-700 border-b-2 border-blue-500'
              : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          📝 歷屆考題簡答 {essayQuestions.length > 0 && <span className="ml-1 text-xs bg-blue-100 text-blue-600 rounded-full px-1.5">{essayQuestions.length}</span>}
        </button>
      </div>

      {qaSubTab === 'lecture' ? (
        <BookQATab bookId={bookId} qaData={qaData} isLoading={isLoading} onCreditsChange={onCreditsChange} />
      ) : (
        <div>
          {essayLoading ? (
            <div className="flex items-center justify-center h-40">
              <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
            </div>
          ) : essayQuestions.length === 0 ? (
            <div className="text-center py-16 text-gray-400">
              <div className="text-5xl mb-3">📝</div>
              <p className="text-base font-medium">尚無歷屆考題簡答</p>
              <p className="text-sm mt-1">管理員尚未上傳考古題，或考古題已全部轉為選擇題</p>
            </div>
          ) : (
            <EssayPracticeMode bookId={bookId} questions={essayQuestions} />
          )}
        </div>
      )}
    </div>
  );
}

// ===== 收藏筆記本元件 =====
// 螢光筆顏色定義
export const HIGHLIGHT_COLORS = [
  { name: '黃色', value: '#FFE066', label: '🟡' },
  { name: '綠色', value: '#A8F0A0', label: '🟢' },
  { name: '粉紅', value: '#FFB3C6', label: '🩷' },
  { name: '藍色', value: '#A0D4FF', label: '🔵' },
  { name: '橘色', value: '#FFD0A0', label: '🟠' },
];

// 將帶有 <mark> 標籤的 HTML 渲染為 React 元素（安全版）
export function HighlightedContent({ html }: { html: string }) {
  return (
    <div
      className="text-sm text-gray-700 leading-relaxed break-words w-full"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

// 將純文字 + highlights 陣列轉換為帶 <mark> 的 HTML
export function applyHighlights(text: string, highlights: Array<{ start: number; end: number; color: string }>): string {
  if (!highlights || highlights.length === 0) return escapeHtml(text);
  // 排序並合併重疊區間
  const sorted = [...highlights].sort((a, b) => a.start - b.start);
  let result = '';
  let pos = 0;
  for (const h of sorted) {
    if (h.start > pos) result += escapeHtml(text.slice(pos, h.start));
    if (h.end > h.start) {
      result += `<mark style="background:${h.color};padding:0 2px;border-radius:2px;">${escapeHtml(text.slice(h.start, h.end))}</mark>`;
    }
    pos = Math.max(pos, h.end);
  }
  if (pos < text.length) result += escapeHtml(text.slice(pos));
  return result;
}

export function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function SavedNotebook({ bookId }: { bookId: number }) {
  const utils = trpc.useUtils();
  const [notebookTab, setNotebookTab] = useState<'text' | 'image'>('text');
  const { data: saved, isLoading } = trpc.smartBookLearning.getSavedMessages.useQuery({ bookId });
  // 圖片筆記
  const { data: imageNotes, isLoading: imageNotesLoading, refetch: refetchImageNotes } = trpc.pdfImageNotes.listByBook.useQuery({ bookId });
  const deleteImageNoteMutation = trpc.pdfImageNotes.delete.useMutation({
    onSuccess: () => {
      refetchImageNotes();
      // 同時 invalidate 全域快取，讓 BookDetail 的「手寫筆記」按鈕即時更新
      utils.pdfImageNotes.listByBook.invalidate({ bookId });
      toast.success('已刪除圖片筆記');
    },
  });
  const [editingImageNote, setEditingImageNote] = useState<{ id: number; imageUrl: string; drawingJson: string | null; pageNumber: number } | null>(null);
  // 新增空白筆記
  const [newBlankNoteOpen, setNewBlankNoteOpen] = useState(false);
  const [newBlankPageInput, setNewBlankPageInput] = useState('1');
  const [blankNoteCanvas, setBlankNoteCanvas] = useState<{ pageNumber: number } | null>(null);
  const updateNoteMutation = trpc.smartBookLearning.updateSavedNote.useMutation({
    onSuccess: () => utils.smartBookLearning.getSavedMessages.invalidate({ bookId }),
  });
  const deleteMutation = trpc.smartBookLearning.deleteSavedMessage.useMutation({
    onSuccess: () => {
      utils.smartBookLearning.getSavedMessages.invalidate({ bookId });
      toast.success('已刪除收藏');
    },
  });
  const updateHighlightsMutation = trpc.smartBookLearning.updateHighlights.useMutation({
    onSuccess: () => utils.smartBookLearning.getSavedMessages.invalidate({ bookId }),
  });
  const deleteMultipleMutation = trpc.smartBookLearning.deleteMultipleSavedMessages.useMutation({
    onSuccess: (_data, vars) => {
      utils.smartBookLearning.getSavedMessages.invalidate({ bookId });
      setSelectedIds(new Set());
      setSelectMode(false);
      toast.success(`已刪除 ${vars.ids.length} 筆收藏`);
    },
  });
  const deleteAllMutation = trpc.smartBookLearning.deleteAllSavedMessages.useMutation({
    onSuccess: () => {
      utils.smartBookLearning.getSavedMessages.invalidate({ bookId });
      setSelectedIds(new Set());
      setSelectMode(false);
      toast.success('已清空所有收藏筆記');
    },
  });

  const [editingNote, setEditingNote] = useState<Record<number, string>>({});
  const [savingNote, setSavingNote] = useState<Record<number, boolean>>({});
  const [expandedItems, setExpandedItems] = useState<Record<number, boolean>>({});
  // 批次選取狀態
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [showDeleteAllConfirm, setShowDeleteAllConfirm] = useState(false);

  const allIds = (saved || []).map((s: any) => s.id);
  const allSelected = allIds.length > 0 && allIds.every((id: number) => selectedIds.has(id));

  const toggleSelectItem = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (allSelected) setSelectedIds(new Set());
    else setSelectedIds(new Set(allIds));
  };

  // 螢光筆工具列狀態
  const [colorPicker, setColorPicker] = useState<{
    itemId: number;
    x: number;
    y: number;
    selectionStart: number;
    selectionEnd: number;
    selectedText: string;
  } | null>(null);
  const colorPickerRef = useRef<HTMLDivElement>(null);

  // 點擊其他地方關閉顏色選擇器
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (colorPickerRef.current && !colorPickerRef.current.contains(e.target as Node)) {
        setColorPicker(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const toggleExpand = (id: number) => {
    setExpandedItems(prev => ({ ...prev, [id]: !prev[id] }));
  };

  // 處理文字選取
  const handleTextSelect = (itemId: number, plainContent: string) => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.toString().trim() === '') {
      return;
    }
    const selectedText = selection.toString();
    // 計算在純文字中的偏移量
    const range = selection.getRangeAt(0);
    const container = range.commonAncestorContainer;
    // 取得最近的 .highlight-content 容器
    const contentEl = (container.nodeType === Node.TEXT_NODE ? container.parentElement : container as Element)?.closest('.highlight-content') as HTMLElement | null;
    if (!contentEl) return;
    // 計算純文字偏移
    const fullText = contentEl.textContent || '';
    const beforeRange = document.createRange();
    beforeRange.setStart(contentEl, 0);
    beforeRange.setEnd(range.startContainer, range.startOffset);
    const start = beforeRange.toString().length;
    const end = start + selectedText.length;
    // 取得選取範圍的 bounding rect
    const rect = range.getBoundingClientRect();
    const containerRect = contentEl.getBoundingClientRect();
    setColorPicker({
      itemId,
      x: rect.left + rect.width / 2 - containerRect.left,
      y: rect.top - containerRect.top - 8,
      selectionStart: start,
      selectionEnd: end,
      selectedText,
    });
  };

  // 套用螢光筆顏色
  const applyColor = (color: string) => {
    if (!colorPicker) return;
    const { itemId, selectionStart, selectionEnd } = colorPicker;
    const item = (saved || []).find((s: any) => s.id === itemId);
    if (!item) return;
    let existing: Array<{ start: number; end: number; color: string }> = [];
    try { existing = JSON.parse(item.highlights || '[]'); } catch { existing = []; }
    // 移除與新標記重疊的舊標記
    const filtered = existing.filter((h) => h.end <= selectionStart || h.start >= selectionEnd);
    filtered.push({ start: selectionStart, end: selectionEnd, color });
    updateHighlightsMutation.mutate({ id: itemId, highlights: JSON.stringify(filtered) });
    setColorPicker(null);
    window.getSelection()?.removeAllRanges();
    toast.success('螢光筆標記已儲存');
  };

  // 清除所有標記
  const clearHighlights = (itemId: number) => {
    updateHighlightsMutation.mutate({ id: itemId, highlights: '[]' });
    toast.success('已清除所有標記');
  };

  // 按章節分組
  const grouped = (saved || []).reduce((acc: Record<string, any[]>, item: any) => {
    const key = item.chapterTitle || `章節 ${item.chapterId}`;
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});

  if (isLoading) return (
    <div className="flex items-center justify-center py-16">
      <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
    </div>
  );

  if (!saved || saved.length === 0) return (
    <div className="text-center py-16 text-gray-400">
      <NotebookPen className="w-12 h-12 mx-auto mb-3 opacity-30" />
      <p className="text-sm">尚無收藏的內容</p>
      <p className="text-xs mt-1">在對話中點擊 AI 回覆旁的 ⭐ 即可收藏</p>
    </div>
  );

  // 按頁碼分組圖片筆記
  const groupedByPage = (imageNotes || []).reduce((acc: Record<number, typeof imageNotes>, note: any) => {
    const key = note.pageNumber as number;
    if (!acc[key]) acc[key] = [];
    acc[key].push(note);
    return acc;
  }, {} as Record<number, any[]>);

  const saveImageNoteMutation = trpc.pdfImageNotes.save.useMutation({
    onSuccess: () => { refetchImageNotes(); toast.success('圖片筆記已儲存'); },
  });

  return (
    <div className="space-y-4">
      {/* Sub-tab 切換 */}
      <div className="flex gap-2 border-b border-gray-100 pb-2">
        <button
          onClick={() => setNotebookTab('text')}
          className={`text-sm px-4 py-1.5 rounded-t-lg transition-colors ${
            notebookTab === 'text'
              ? 'bg-purple-100 text-purple-700 font-medium'
              : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          📝 文字筆記
        </button>
        <button
          onClick={() => setNotebookTab('image')}
          className={`text-sm px-4 py-1.5 rounded-t-lg transition-colors ${
            notebookTab === 'image'
              ? 'bg-blue-100 text-blue-700 font-medium'
              : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          🖼️ 圖片筆記
        </button>
      </div>

      {/* 圖片筆記 Tab */}
      {notebookTab === 'image' && (
        <div className="space-y-4">
          {imageNotesLoading ? (
            <div className="text-center py-8 text-gray-400">
              <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" />
              <p className="text-sm">載入中…</p>
            </div>
          ) : !imageNotes || imageNotes.length === 0 ? (
            <div className="text-center py-16 text-gray-400">
              <ImageIcon className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p className="text-sm">尚無圖片筆記</p>
              <p className="text-xs mt-1">在 PDF 閱讀器中點擊「畫板筆記」即可截圖書寫</p>
            </div>
          ) : (
            Object.entries(groupedByPage)
              .sort(([a], [b]) => Number(a) - Number(b))
              .map(([pageNum, notes]) => (
                <div key={pageNum} className="space-y-2">
                  <div className="flex items-center gap-2 text-xs text-gray-500 font-medium">
                    <FileText className="w-3.5 h-3.5" />
                    第 {pageNum} 頁
                    <span className="text-gray-300">({(notes as any[]).length} 張)</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {(notes as any[]).map((note: any) => (
                      <div key={note.id} className="relative group rounded-lg overflow-hidden border border-gray-200 bg-gray-50">
                        <img
                          src={note.imageUrl}
                          alt={`第${pageNum}頁筆記`}
                          className="w-full object-contain cursor-pointer"
                          style={{ maxHeight: 180 }}
                          onClick={() => setEditingImageNote({ id: note.id, imageUrl: note.imageUrl, drawingJson: note.drawingJson, pageNumber: note.pageNumber })}
                        />
                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center gap-2 opacity-0 group-hover:opacity-100">
                          <button
                            onClick={() => setEditingImageNote({ id: note.id, imageUrl: note.imageUrl, drawingJson: note.drawingJson, pageNumber: note.pageNumber })}
                            className="bg-white/90 text-blue-600 text-xs px-2 py-1 rounded-lg flex items-center gap-1"
                          >
                            <Pencil className="w-3 h-3" />編輯
                          </button>
                          <button
                            onClick={() => { if (confirm('確定刪除此筆記？')) deleteImageNoteMutation.mutate({ id: note.id }); }}
                            className="bg-white/90 text-red-500 text-xs px-2 py-1 rounded-lg flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" />刪除
                          </button>
                        </div>
                        <p className="text-xs text-gray-400 px-2 py-1 truncate">
                          {new Date(typeof note.createdAt === 'string' && !note.createdAt.endsWith('Z') ? note.createdAt + 'Z' : note.createdAt).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ))
          )}
        </div>
      )}

      {/* 編輯圖片筆記的全螢幕 DrawingCanvas Modal */}
      {editingImageNote && (
        <div className="fixed inset-0 z-[100] bg-black">
          <DrawingCanvas
            backgroundImage={editingImageNote.imageUrl}
            initialPagesJson={editingImageNote.drawingJson || undefined}
            onSubmit={() => setEditingImageNote(null)}
            onSave={(imageDataUrl, pagesJson) => {
              saveImageNoteMutation.mutate({
                bookId,
                pageNumber: editingImageNote.pageNumber,
                imageUrl: editingImageNote.imageUrl,
                drawingJson: pagesJson,
                id: editingImageNote.id,
              });
            }}
            onCancel={() => setEditingImageNote(null)}
            saveLabel="儲存筆記"
          />
        </div>
      )}

      {/* 文字筆記 Tab */}
      {notebookTab === 'text' && (
      <div className="space-y-6">
      {/* 批次操作工具列 */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-gray-100">
        <div className="flex items-center gap-2">
          {!selectMode ? (
            <button
              onClick={() => setSelectMode(true)}
              className="text-xs text-gray-500 hover:text-purple-600 border border-gray-200 hover:border-purple-300 px-3 py-1.5 rounded-lg flex items-center gap-1.5"
            >
              ☑️ 批次選取
            </button>
          ) : (
            <>
              <button
                onClick={toggleSelectAll}
                className="text-xs text-purple-600 border border-purple-300 px-3 py-1.5 rounded-lg flex items-center gap-1.5"
              >
                {allSelected ? '取消全選' : '全選'}
              </button>
              {selectedIds.size > 0 && (
                <button
                  onClick={() => deleteMultipleMutation.mutate({ ids: Array.from(selectedIds) })}
                  disabled={deleteMultipleMutation.isPending}
                  className="text-xs bg-red-500 hover:bg-red-600 text-white px-3 py-1.5 rounded-lg flex items-center gap-1.5 disabled:opacity-50"
                >
                  {deleteMultipleMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                  刪除已選 ({selectedIds.size})
                </button>
              )}
              <button
                onClick={() => { setSelectMode(false); setSelectedIds(new Set()); }}
                className="text-xs text-gray-400 hover:text-gray-600 px-2 py-1.5"
              >取消</button>
            </>
          )}
        </div>
        {/* 一鍵清空按鈕 */}
        {!showDeleteAllConfirm ? (
          <button
            onClick={() => setShowDeleteAllConfirm(true)}
            className="text-xs text-red-400 hover:text-red-600 border border-red-200 hover:border-red-400 px-3 py-1.5 rounded-lg flex items-center gap-1.5"
          >
            🗑️ 一鍵清空
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <span className="text-xs text-red-500">確定要刪除全部收藏？</span>
            <button
              onClick={() => deleteAllMutation.mutate({ bookId })}
              disabled={deleteAllMutation.isPending}
              className="text-xs bg-red-500 hover:bg-red-600 text-white px-3 py-1 rounded-lg disabled:opacity-50 flex items-center gap-1"
            >
              {deleteAllMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
              確定刪除
            </button>
            <button
              onClick={() => setShowDeleteAllConfirm(false)}
              className="text-xs text-gray-400 hover:text-gray-600 px-2 py-1"
            >取消</button>
          </div>
        )}
      </div>
      {Object.entries(grouped).map(([chapterTitle, items]: [string, any[]]) => (
        <div key={chapterTitle}>
          <h3 className="text-sm font-semibold text-purple-700 mb-3 flex items-center gap-2">
            <BookmarkCheck className="w-4 h-4" />
            {chapterTitle}
            <span className="text-xs text-gray-400 font-normal">({items.length} 則)</span>
          </h3>
          <div className="space-y-3">
            {items.map((item: any) => {
              const noteVal = editingNote[item.id] !== undefined ? editingNote[item.id] : (item.note || '');
              const isDirty = editingNote[item.id] !== undefined && editingNote[item.id] !== (item.note || '');
              // 螢光筆標記資料
              let highlights: Array<{ start: number; end: number; color: string }> = [];
              try { highlights = JSON.parse(item.highlights || '[]'); } catch { highlights = []; }
              const hasHighlights = highlights.length > 0;
              // 純文字內容（用於螢光筆偏移計算），過濾掉 options/answer/complete 代碼塊
              const plainContent = (item.content || '')
                .replace(/```options\n[\s\S]*?\n```/g, '')
                .replace(/```answer\n[\s\S]*?\n```/g, '')
                .replace(/```complete[\s\S]*?```/g, '')
                .replace(/```complete/g, '')
                .trim();
              // 將螢光筆標記套用到純文字
              const highlightedHtml = applyHighlights(plainContent, highlights);
              const isSelected = selectedIds.has(item.id);
              return (
                <div
                  key={item.id}
                  className={`bg-white border rounded-xl overflow-hidden flex gap-2 ${
                    isSelected ? 'border-purple-400 ring-1 ring-purple-300' : 'border-gray-200'
                  }`}
                >
                  {/* 勾選框（批次選取模式） */}
                  {selectMode && (
                    <div className="flex items-start pt-4 pl-3">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectItem(item.id)}
                        className="w-4 h-4 accent-purple-600 cursor-pointer"
                      />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                  {/* AI 回覆內容 */}
                  <div className="px-4 pt-3 pb-2 bg-blue-50 border-b border-blue-100">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <p className="text-xs text-blue-500">🤖 AI 回覆</p>
                        </div>
                        {/* AI 回覆內容區域 */}
                        <div className="relative">
                          <div
                            className={`text-sm text-gray-700 leading-relaxed break-words w-full ${
                              expandedItems[item.id] ? '' : 'line-clamp-4 overflow-hidden'
                            }`}
                          >
                            <ReactMarkdown
                              remarkPlugins={[remarkGfm]}
                              components={{
                                p: ({children}) => <p className="mb-2 last:mb-0">{children}</p>,
                                strong: ({children}) => <strong className="font-semibold">{children}</strong>,
                                ul: ({children}) => <ul className="list-disc pl-4 mb-2">{children}</ul>,
                                ol: ({children}) => <ol className="list-decimal pl-4 mb-2">{children}</ol>,
                                li: ({children}) => <li className="mb-0.5">{children}</li>,
                                code: ({children}) => <code className="bg-gray-100 px-1 rounded text-xs">{children}</code>,
                              }}
                            >{plainContent}</ReactMarkdown>
                          </div>
                          {/* 螢光筆功能暫時關閉 */}
                          {false && colorPicker && colorPicker.itemId === item.id && (
                            <div
                              ref={colorPickerRef}
                              className="absolute z-50 flex items-center gap-1 bg-white border border-gray-200 rounded-full shadow-lg px-2 py-1.5"
                              style={{
                                left: `${colorPicker.x}px`,
                                top: `${colorPicker.y}px`,
                                transform: 'translate(-50%, -100%)',
                              }}
                            >
                              <span className="text-xs text-gray-500 mr-1">螢光筆：</span>
                              {HIGHLIGHT_COLORS.map((c) => (
                                <button
                                  key={c.value}
                                  onClick={() => applyColor(c.value)}
                                  className="w-6 h-6 rounded-full border-2 border-white shadow hover:scale-110 transition-transform"
                                  style={{ background: c.value }}
                                  title={c.name}
                                />
                              ))}
                              <button
                                onClick={() => setColorPicker(null)}
                                className="ml-1 text-xs text-gray-400 hover:text-gray-600 px-1"
                              >✕</button>
                            </div>
                          )}
                        </div>
                        {/* 展開/收合按鈕 */}
                        <button
                          onClick={() => toggleExpand(item.id)}
                          className="mt-1.5 text-xs text-blue-400 hover:text-blue-600 flex items-center gap-1"
                        >
                          {expandedItems[item.id] ? (
                            <>▲ 收合</>
                          ) : (
                            <>▼ 展開全文</>
                          )}
                        </button>
                      </div>
                      <button
                        onClick={() => deleteMutation.mutate({ id: item.id })}
                        disabled={deleteMutation.isPending}
                        className="shrink-0 p-1.5 text-gray-300 hover:text-red-400 hover:bg-red-50 rounded-lg transition-colors"
                        title="刪除收藏"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-xs text-gray-400 mt-1">
                      {new Date(typeof item.createdAt === 'string' && !item.createdAt.endsWith('Z') ? item.createdAt + 'Z' : item.createdAt).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                  {/* 筆記區 */}
                  <div className="px-4 py-3">
                    <p className="text-xs text-gray-500 mb-1.5 flex items-center gap-1">
                      <Pencil className="w-3 h-3" />我的筆記
                    </p>
                    <textarea
                      value={noteVal}
                      onChange={(e) => setEditingNote(prev => ({ ...prev, [item.id]: e.target.value }))}
                      placeholder="在這裡輸入你的筆記…"
                      rows={3}
                      className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 resize-none focus:outline-none focus:ring-2 focus:ring-purple-300 focus:border-transparent placeholder-gray-300"
                    />
                    {isDirty && (
                      <div className="flex justify-end mt-1.5 gap-2">
                        <button
                          onClick={() => setEditingNote(prev => { const n = {...prev}; delete n[item.id]; return n; })}
                          className="text-xs text-gray-400 hover:text-gray-600 px-2 py-1"
                        >取消</button>
                        <button
                          onClick={async () => {
                            setSavingNote(prev => ({ ...prev, [item.id]: true }));
                            await updateNoteMutation.mutateAsync({ id: item.id, note: noteVal });
                            setEditingNote(prev => { const n = {...prev}; delete n[item.id]; return n; });
                            setSavingNote(prev => ({ ...prev, [item.id]: false }));
                            toast.success('筆記已儲存');
                          }}
                          disabled={savingNote[item.id]}
                          className="text-xs bg-purple-600 hover:bg-purple-700 text-white px-3 py-1 rounded-lg flex items-center gap-1 disabled:opacity-50"
                        >
                          {savingNote[item.id] ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                          儲存
                        </button>
                      </div>
                    )}
                  </div>
                  </div>{/* end flex-1 wrapper */}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
      )}
    </div>
  );
}

// ===== 考古題 Tab 元件 =====
export function BookExamTab({ bookId }: { bookId: number }) {
  // 兩層下拉 state
  const [selectedBookId, setSelectedBookId] = useState<number | null>(null);
  const [selectedSetId, setSelectedSetId] = useState<number | null>(null);
  const [practiceMode, setPracticeMode] = useState<'list' | 'practice' | 'wrongbook' | 'trend'>('list');
  const [currentQuestionIdx, setCurrentQuestionIdx] = useState(0);
  const [practiceCount, setPracticeCount] = useState<number | 'all'>(20);
  const [practiceQuestions, setPracticeQuestions] = useState<any[]>([]); // 含 shuffledOptions/shuffledCorrectIndex
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null);
  const [trendResult, setTrendResult] = useState<string>('');
  const [trendLoading, setTrendLoading] = useState(false);
  const [startingPractice, setStartingPractice] = useState(false);
  // 變化題
  const [variationQ, setVariationQ] = useState<{ question: string; options: string[]; correctIndex: number; explanation: string } | null>(null);
  const [variationSelected, setVariationSelected] = useState<number | null>(null);
  const [variationSubmitted, setVariationSubmitted] = useState(false);
  const [variationLoading, setVariationLoading] = useState(false);

  // 新題庫中心 API
  const booksWithSetsQuery = trpc.questionBankCenter.getBooksWithSets.useQuery();
  const setsQuery = trpc.questionBankCenter.getLinkedSets.useQuery(
    { bookId: selectedBookId ?? 0 },
    { enabled: !!selectedBookId }
  );
  const bankQsQuery = trpc.questionBankCenter.getQuestionsForPractice.useQuery(
    { bankSetId: selectedSetId ?? 0, limit: typeof practiceCount === 'number' ? practiceCount : 999 },
    { enabled: false }
  );
  const wrongBookQuery = trpc.questionBankCenter.getWrongBook.useQuery(
    { bookId: selectedBookId ?? bookId },
    { enabled: practiceMode === 'wrongbook' }
  );
  const submitAnswerMutation = trpc.questionBankCenter.submitAnswer.useMutation();
  const variationMutation = trpc.questionBankCenter.generateVariation.useMutation();
  const saveNoteMutation = trpc.examSetStudent.saveNote.useMutation();
  const trendMutation = trpc.examSetStudent.analyzeTrend.useMutation();

  // 選項打亂函數
  const shuffleOptions = (q: any) => {
    const rawOpts: string[] = typeof q.options === 'string' ? JSON.parse(q.options) : (q.options || []);
    const correctAnswer = rawOpts[q.correctIndex ?? 0];
    const shuffled = [...rawOpts];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return { ...q, shuffledOptions: shuffled, shuffledCorrectIndex: shuffled.indexOf(correctAnswer) };
  };

  const questions = practiceQuestions;
  const currentQ = questions[currentQuestionIdx];

  const handleSubmitAnswer = async () => {
    if (!currentQ || selectedOption === null) return;
    const isCorrect = selectedOption === currentQ.shuffledCorrectIndex;
    setSubmitted(true);
    try {
      await submitAnswerMutation.mutateAsync({
        questionId: currentQ.id,
        shuffledOptions: currentQ.shuffledOptions,
        shuffledCorrectIndex: currentQ.shuffledCorrectIndex,
        userAnswer: selectedOption,
      });
    } catch (e) { /* 靜默失敗 */ }
  };

  const handleNextQuestion = () => {
    if (currentQuestionIdx < questions.length - 1) {
      setCurrentQuestionIdx(i => i + 1);
      setSelectedOption(null);
      setSubmitted(false);
      setVariationQ(null);
      setVariationSelected(null);
      setVariationSubmitted(false);
    } else {
      toast.success(`🎉 已完成本次 ${questions.length} 道題目！`);
      setPracticeMode('list');
      setSelectedSetId(null);
      setCurrentQuestionIdx(0);
      setPracticeQuestions([]);
      setSelectedOption(null);
      setSubmitted(false);
      setVariationQ(null);
    }
  };

  const handleGenerateVariation = async () => {
    if (!currentQ) return;
    setVariationLoading(true);
    setVariationQ(null);
    setVariationSelected(null);
    setVariationSubmitted(false);
    try {
      const res = await variationMutation.mutateAsync({
        questionId: currentQ.id,
      });
      setVariationQ(res);
    } catch (e) {
      toast.error('出題失敗，請再試一次');
    } finally {
      setVariationLoading(false);
    }
  };

  // 考古題集列表
  if (practiceMode === 'list') {
    const books = booksWithSetsQuery.data ?? [];
    const sets = setsQuery.data ?? [];
    const selectedBook = books.find((b: any) => b.id === selectedBookId);
    const selectedSet = sets.find((s: any) => s.id === selectedSetId);

    return (
      <div className="space-y-5">
        {/* 標題列 */}
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-gray-800">📝 考古題練習</h3>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPracticeMode('trend')}
              className="flex items-center gap-1 text-sm text-purple-600 hover:text-purple-700 border border-purple-200 rounded-lg px-3 py-1.5"
            >
              <span>📊</span> 考點趨勢
            </button>
            <button
              onClick={() => setPracticeMode('wrongbook')}
              className="flex items-center gap-1 text-sm text-red-600 hover:text-red-700 border border-red-200 rounded-lg px-3 py-1.5"
            >
              <span>❌</span> 錯題本
            </button>
          </div>
        </div>

        {/* 層一：選題庫書 */}
        <div className="space-y-2">
          <label className="text-sm font-semibold text-gray-700">📚 選擇題庫書</label>
          {booksWithSetsQuery.isLoading ? (
            <div className="flex items-center gap-2 text-sm text-gray-400 py-2">
              <Loader2 className="w-4 h-4 animate-spin" /> 載入中…
            </div>
          ) : books.length === 0 ? (
            <div className="text-sm text-gray-400 py-2">尚未有考古題，請等待老師上傳</div>
          ) : (
            <select
              value={selectedBookId ?? ''}
              onChange={e => {
                const val = e.target.value ? Number(e.target.value) : null;
                setSelectedBookId(val);
                setSelectedSetId(null); // 清空題庫集選擇
              }}
              className="w-full border border-gray-300 rounded-xl px-4 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-red-300 focus:border-red-400"
            >
              <option value="">— 請選擇書本 —</option>
              {books.map((b: any) => (
                <option key={b.id} value={b.id}>{b.title}</option>
              ))}
            </select>
          )}
        </div>

        {/* 層二：選考古題集（選了書才顯示） */}
        {selectedBookId && (
          <div className="space-y-2">
            <label className="text-sm font-semibold text-gray-700">📝 選擇考古題集</label>
            {setsQuery.isLoading ? (
              <div className="flex items-center gap-2 text-sm text-gray-400 py-2">
                <Loader2 className="w-4 h-4 animate-spin" /> 載入中…
              </div>
            ) : sets.length === 0 ? (
              <div className="text-sm text-gray-400 py-2">此書尚無考古題集</div>
            ) : (
              <select
                value={selectedSetId ?? ''}
                onChange={e => setSelectedSetId(e.target.value ? Number(e.target.value) : null)}
                className="w-full border border-gray-300 rounded-xl px-4 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-red-300 focus:border-red-400"
              >
                <option value="">— 請選擇考古題集 —</option>
                {sets.map((s: any) => (
                  <option key={s.id} value={s.id}>
                    {s.title}{s.questionCount ? ` （${s.questionCount}題）` : ''}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {/* 層三：每次練習題數（選了題庫集才顯示） */}
        {selectedSetId && (
          <div className="space-y-2">
            <label className="text-sm font-semibold text-gray-700">🎯 每次練習題數</label>
            <div className="flex items-center gap-2">
              {([10, 20, 30] as const).map(n => (
                <button
                  key={n}
                  onClick={() => setPracticeCount(n)}
                  className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors border ${
                    practiceCount === n
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-white text-gray-600 border-gray-300 hover:bg-red-50 hover:border-red-300'
                  }`}
                >{n} 題</button>
              ))}
              <button
                onClick={() => setPracticeCount('all')}
                className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors border ${
                  practiceCount === 'all'
                    ? 'bg-red-600 text-white border-red-600'
                    : 'bg-white text-gray-600 border-gray-300 hover:bg-red-50 hover:border-red-300'
                }`}
              >全部</button>
            </div>
          </div>
        )}

        {/* 開始練習按鈕 */}
        {selectedSetId && (
          <button
            disabled={startingPractice}
            onClick={async () => {
              setStartingPractice(true);
              setCurrentQuestionIdx(0);
              setSelectedOption(null);
              setSubmitted(false);
              setVariationQ(null);
              setPracticeQuestions([]);
              try {
                const res = await bankQsQuery.refetch();
                if (res.data && res.data.length > 0) {
                  // 後端已打亂，直接使用
                  const sliced = practiceCount === 'all'
                    ? res.data
                    : res.data.slice(0, practiceCount as number);
                  setPracticeQuestions(sliced);
                  setPracticeMode('practice');
                } else {
                  toast.error('此題庫尚無已審核的題目');
                }
              } catch (e) {
                toast.error('載入題目失敗，請再試一次');
              } finally {
                setStartingPractice(false);
              }
            }}
            className="w-full bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-semibold py-3 rounded-xl text-sm flex items-center justify-center gap-2 transition-colors"
          >
            {startingPractice ? <><Loader2 className="w-4 h-4 animate-spin" /> 載入中…</> : '🚀 開始練習'}
          </button>
        )}
      </div>
    );
  }

  // 錯題本
  if (practiceMode === 'wrongbook') {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <button onClick={() => setPracticeMode('list')} className="text-gray-500 hover:text-gray-700">
            ← 返回
          </button>
          <h3 className="text-lg font-bold text-gray-800">❌ 錯題本</h3>
        </div>
        {wrongBookQuery.isLoading ? (
          <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>
        ) : !wrongBookQuery.data?.length ? (
          <div className="text-center py-12 text-gray-400">
            <p className="text-4xl mb-3">🎉</p>
            <p>太棒了！目前沒有錯題</p>
          </div>
        ) : (
          <div className="space-y-4">
            {wrongBookQuery.data.map((item: any) => {
              const q = item.question;
              return (
              <div key={item.id} className="bg-white border border-red-100 rounded-xl p-4 shadow-sm">
                <div className="flex items-start justify-between mb-2">
                  <span className="text-xs bg-red-100 text-red-600 px-2 py-0.5 rounded-full">答錯 {item.wrongCount} 次</span>
                  <span className="text-xs text-gray-400">{q?.questionType === 'choice' ? '選擇題' : '簡答題'}</span>
                </div>
                <p className="text-sm text-gray-800 mb-2 whitespace-pre-wrap">{q?.questionText}</p>
                {q?.questionType === 'choice' && q?.options && (
                  <div className="space-y-1 mb-2">
                    {(typeof q.options === 'string' ? JSON.parse(q.options) : q.options).map((opt: any, i: number) => (
                      <div key={i} className={`text-xs px-2 py-1 rounded ${
                        opt.isCorrect ? 'bg-green-100 text-green-700' : 'bg-gray-50 text-gray-600'
                      }`}>{opt.label}. {opt.text}</div>
                    ))}
                  </div>
                )}
                {q?.answerText && <p className="text-xs text-green-700 bg-green-50 rounded p-2 mb-2">✅ 標準答案：{q.answerText}</p>}
                {/* 筆記 */}
                <div className="mt-2 border-t pt-2">
                  {editingNoteId === item.questionId ? (
                    <div className="space-y-2">
                      <textarea
                        value={noteText}
                        onChange={e => setNoteText(e.target.value)}
                        placeholder="寫下你的筆記..."
                        className="w-full text-sm border rounded-lg p-2 min-h-[80px] resize-none"
                      />
                      <div className="flex gap-2">
                        <button
                          onClick={async () => {
                            await saveNoteMutation.mutateAsync({ questionId: item.questionId, noteText });
                            setEditingNoteId(null);
                            wrongBookQuery.refetch();
                            toast.success('筆記已儲存');
                          }}
                          className="text-xs bg-blue-600 text-white px-3 py-1 rounded-lg"
                        >儲存</button>
                        <button onClick={() => setEditingNoteId(null)} className="text-xs text-gray-500">取消</button>
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={() => { setEditingNoteId(item.questionId); setNoteText(item.note?.noteText || ''); }}
                      className="text-xs text-blue-600 hover:text-blue-700"
                    >
                      {item.note?.noteText ? `📝 ${item.note.noteText}` : '＋ 新增筆記'}
                    </button>
                  )}
                </div>
              </div>
            );
            })}
          </div>
        )}
      </div>
    );
  }

  // 考點趨勢分析模式
  if (practiceMode === 'trend') {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <button onClick={() => setPracticeMode('list')} className="text-gray-500 hover:text-gray-700">
            ← 返回
          </button>
          <h3 className="text-lg font-bold text-gray-800">📊 考點趨勢分析</h3>
        </div>
        <div className="bg-purple-50 border border-purple-200 rounded-xl p-4">
          <p className="text-sm text-gray-600 mb-3">會分析所有考古題集的題目，找出高頻考點、年份分布趨勢，幫助您抓重點複習。</p>
          <button
            onClick={async () => {
              setTrendLoading(true);
              setTrendResult('');
              try {
                const res = await trendMutation.mutateAsync({ smartBookId: bookId });
                setTrendResult(res.analysis);
              } catch (e) {
                toast.error('分析失敗，請再試一次');
              } finally {
                setTrendLoading(false);
              }
            }}
            disabled={trendLoading}
            className="w-full bg-purple-600 text-white py-2.5 rounded-lg text-sm font-medium hover:bg-purple-700 disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {trendLoading ? <><Loader2 className="w-4 h-4 animate-spin" /> AI 分析中…</> : '🤖 開始 AI 趨勢分析'}
          </button>
        </div>
        {trendResult && (
          <div className="bg-white border rounded-xl p-4 shadow-sm">
            <p className="text-sm font-semibold text-purple-700 mb-2">📊 分析結果</p>
            <div className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">{trendResult}</div>
          </div>
        )}
      </div>
    );
  }

  // 練習模式
  if (practiceMode === 'practice') {
    const optionLabels = ['A', 'B', 'C', 'D', 'E'];
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setPracticeMode('list');
              setSelectedSetId(null);
              setCurrentQuestionIdx(0);
              setSubmitted(false);
              setPracticeQuestions([]);
              setVariationQ(null);
            }}
            className="text-gray-500 hover:text-gray-700"
          >
            ← 返回
          </button>
          <h3 className="text-lg font-bold text-gray-800">第 {currentQuestionIdx + 1} / {questions.length} 題</h3>
        </div>

        {!currentQ ? (
          <div className="text-center py-12 text-gray-400">載入中...</div>
        ) : (
          <div className="bg-white border rounded-xl p-5 shadow-sm space-y-4">
            {/* 題目標籤 */}
            {currentQ.sourceLabel && (
              <span className="inline-block text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full">
                {currentQ.sourceLabel}
              </span>
            )}
            {/* 題目文字 */}
            <p className="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed">
              {currentQ.questionNo ? `${currentQ.questionNo}. ` : ''}{currentQ.question}
            </p>
            {/* 選項（已由後端打亂） */}
            {currentQ.shuffledOptions && (
              <div className="space-y-2">
                {currentQ.shuffledOptions.map((opt: string, i: number) => {
                  const isSelected = selectedOption === i;
                  const isCorrect = i === currentQ.shuffledCorrectIndex;
                  let cls = 'w-full text-left border rounded-xl px-4 py-2.5 text-sm transition-colors ';
                  if (submitted) {
                    cls += isCorrect
                      ? 'bg-green-100 border-green-400 text-green-800 font-medium'
                      : isSelected
                        ? 'bg-red-100 border-red-400 text-red-800'
                        : 'bg-gray-50 text-gray-400 border-gray-200';
                  } else {
                    cls += isSelected
                      ? 'bg-blue-50 border-blue-400 text-blue-800'
                      : 'bg-gray-50 hover:bg-blue-50 hover:border-blue-300 text-gray-700 border-gray-200 cursor-pointer';
                  }
                  return (
                    <button key={i} className={cls} disabled={submitted} onClick={() => setSelectedOption(i)}>
                      <span className="font-semibold mr-2">{optionLabels[i]}.</span>{opt}
                      {submitted && isCorrect && <span className="ml-2">✅</span>}
                      {submitted && isSelected && !isCorrect && <span className="ml-2">❌</span>}
                    </button>
                  );
                })}
              </div>
            )}
            {/* 提交按鈕 */}
            {!submitted && (
              <button
                onClick={handleSubmitAnswer}
                disabled={selectedOption === null}
                className="w-full bg-red-600 text-white py-2.5 rounded-xl text-sm font-medium hover:bg-red-700 disabled:opacity-50"
              >
                提交答案
              </button>
            )}
            {/* 提交後：解析 */}
            {submitted && currentQ.explanation && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
                <p className="text-xs font-semibold text-blue-700 mb-1">📌 解析</p>
                <p className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">{currentQ.explanation}</p>
              </div>
            )}
            {/* 提交後：出變化題按鈕 */}
            {submitted && !variationQ && (
              <button
                onClick={handleGenerateVariation}
                disabled={variationLoading}
                className="w-full border border-purple-400 text-purple-600 py-2.5 rounded-xl text-sm font-medium hover:bg-purple-50 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {variationLoading ? <><Loader2 className="w-4 h-4 animate-spin" /> AI 出題中…</> : '🔄 出一道變化題'}
              </button>
            )}
            {/* 變化題 */}
            {variationQ && (
              <div className="border border-purple-200 bg-purple-50 rounded-xl p-4 space-y-3">
                <p className="text-xs font-semibold text-purple-700">🤖 AI 變化題</p>
                <p className="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed">{variationQ.question}</p>
                <div className="space-y-2">
                  {variationQ.options.map((opt: string, i: number) => {
                    const isVarSelected = variationSelected === i;
                    const isVarCorrect = i === variationQ.correctIndex;
                    let vcls = 'w-full text-left border rounded-xl px-4 py-2.5 text-sm transition-colors ';
                    if (variationSubmitted) {
                      vcls += isVarCorrect
                        ? 'bg-green-100 border-green-400 text-green-800 font-medium'
                        : isVarSelected
                          ? 'bg-red-100 border-red-400 text-red-800'
                          : 'bg-gray-50 text-gray-400 border-gray-200';
                    } else {
                      vcls += isVarSelected
                        ? 'bg-purple-100 border-purple-400 text-purple-800'
                        : 'bg-white hover:bg-purple-50 hover:border-purple-300 text-gray-700 border-gray-200 cursor-pointer';
                    }
                    return (
                      <button key={i} className={vcls} disabled={variationSubmitted} onClick={() => setVariationSelected(i)}>
                        <span className="font-semibold mr-2">{optionLabels[i]}.</span>{opt}
                      </button>
                    );
                  })}
                </div>
                {!variationSubmitted && (
                  <button
                    onClick={() => setVariationSubmitted(true)}
                    disabled={variationSelected === null}
                    className="w-full bg-purple-600 text-white py-2 rounded-xl text-sm font-medium hover:bg-purple-700 disabled:opacity-50"
                  >
                    提交變化題答案
                  </button>
                )}
                {variationSubmitted && variationQ.explanation && (
                  <div className="bg-white border border-purple-100 rounded-lg p-3">
                    <p className="text-xs font-semibold text-purple-700 mb-1">📌 變化題解析</p>
                    <p className="text-sm text-gray-700 whitespace-pre-wrap">{variationQ.explanation}</p>
                  </div>
                )}
              </div>
            )}
            {/* 下一題 */}
            {submitted && (
              <button
                onClick={handleNextQuestion}
                className="w-full bg-gray-800 text-white py-2.5 rounded-xl text-sm font-medium hover:bg-gray-900"
              >
                {currentQuestionIdx < questions.length - 1 ? '下一題 →' : '完成練習 🎉'}
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  return null;
}

// ===== 活題練習 Tab =====
export function BookLivePracticeTab({ bookId }: { bookId: number }) {
  const [mode, setMode] = useState<'list' | 'practice' | 'result'>('list');
  const [practiceCount, setPracticeCount] = useState<number | 'all'>(10);
  const [practiceQuestions, setPracticeQuestions] = useState<any[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongIds, setWrongIds] = useState<number[]>([]);
  const [wrongOnly, setWrongOnly] = useState(false);
  // 題庫來源：'legacy'=舊考古題, 'bank'=題庫中心(PDF辨識)
  const [bankSource, setBankSource] = useState<'legacy' | 'bank'>('legacy');
  const [selectedBankSetId, setSelectedBankSetId] = useState<number | null>(null);
  // 變化題狀態
  const [variationQ, setVariationQ] = useState<{ sourceQuestionId: number; sourceLabel: string; question: string; options: string[]; correctIndex: number; explanation: string } | null>(null);
  const [variationSelected, setVariationSelected] = useState<number | null>(null);
  const [variationSubmitted, setVariationSubmitted] = useState(false);
  const [variationLoading, setVariationLoading] = useState(false);
  const [usedSourceIds, setUsedSourceIds] = useState<number[]>([]);
  // 題庫中心變化題
  const [bankVariationQ, setBankVariationQ] = useState<{ question: string; options: string[]; correctIndex: number; explanation: string } | null>(null);
  const [bankVariationSelected, setBankVariationSelected] = useState<number | null>(null);
  const [bankVariationSubmitted, setBankVariationSubmitted] = useState(false);
  const [bankVariationLoading, setBankVariationLoading] = useState(false);

  const { data: approvedData, isLoading } = trpc.examSource.listApproved.useQuery({ bookId });
  const recordMutation = trpc.examSource.recordPractice.useMutation();
  const variationMutation = trpc.examSource.generateExamVariation.useMutation();
  // 題庫中心
  const { data: linkedSets = [] } = trpc.questionBankCenter.getLinkedSets.useQuery({ bookId });
  const bankVariationMutation = trpc.questionBankCenter.generateVariation.useMutation();
  const bankAnswerMutation = trpc.questionBankCenter.submitAnswer.useMutation();
  // 取得選定題庫集的題目（練習模式時）
  const [bankPracticeQs, setBankPracticeQs] = useState<any[]>([]);
  const [bankPracticeIdx, setBankPracticeIdx] = useState(0);
  const [bankPracticeSelected, setBankPracticeSelected] = useState<number | null>(null);
  const [bankPracticeSubmitted, setBankPracticeSubmitted] = useState(false);
  const [bankPracticeCorrect, setBankPracticeCorrect] = useState(0);
  const [bankPracticeMode, setBankPracticeMode] = useState<'list' | 'practice' | 'result'>('list');
  const [bankPracticeCount, setBankPracticeCount] = useState<number | 'all'>(10);
  const bankQsQuery = trpc.questionBankCenter.getQuestionsForPractice.useQuery(
    { bankSetId: selectedBankSetId ?? 0, limit: typeof bankPracticeCount === 'number' ? bankPracticeCount : 999 },
    { enabled: false }
  );

  const allQuestions = approvedData?.questions ?? [];
  const currentQ = practiceQuestions[currentIdx];

  // 前端選項打亂（每次練習都重新打亂，選項文字一字不漏）
  const shuffleOptions = (q: any) => {
    let opts: string[];
    try {
      opts = typeof q.options === 'string' ? JSON.parse(q.options) : [...q.options];
    } catch { return q; }
    if (!Array.isArray(opts) || opts.length === 0) return q;
    const correctAnswer = opts[q.correctIndex ?? 0];
    for (let i = opts.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [opts[i], opts[j]] = [opts[j], opts[i]];
    }
    return { ...q, options: opts, correctIndex: opts.indexOf(correctAnswer) };
  };

  const startPractice = () => {
    const pool = wrongOnly
      ? allQuestions.filter((q: any) => wrongIds.includes(q.id))
      : allQuestions;
    // 題目順序打亂
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    const sliced = practiceCount === 'all' ? shuffled : shuffled.slice(0, practiceCount as number);
    // 每題選項順序也在前端重新打亂（每次練習都不同）
    setPracticeQuestions(sliced.map(shuffleOptions));
    setCurrentIdx(0);
    setSelectedOption(null);
    setSubmitted(false);
    setCorrectCount(0);
    setMode('practice');
  };

  const handleSubmit = () => {
    if (selectedOption === null || !currentQ) return;
    const isCorrect = selectedOption === currentQ.correctIndex;
    if (isCorrect) setCorrectCount(c => c + 1);
    else setWrongIds(prev => prev.includes(currentQ.id) ? prev : [...prev, currentQ.id]);
    recordMutation.mutate({ questionId: currentQ.id, selectedIndex: selectedOption, isCorrect });
    setSubmitted(true);
  };

  const handleNext = () => {
    if (currentIdx < practiceQuestions.length - 1) {
      setCurrentIdx(i => i + 1);
      setSelectedOption(null);
      setSubmitted(false);
    } else {
      setMode('result');
    }
  };

  const OPTION_LABELS = ['A', 'B', 'C', 'D'];

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-amber-500"></div>
      </div>
    );
  }

  if (allQuestions.length === 0) {
    return (
      <div className="text-center py-16 text-gray-400">
        <span className="text-4xl block mb-3">🔀</span>
        <p className="font-medium">尚無可用的活題練習</p>
        <p className="text-sm mt-1">管理員審核考古題後即可開始練習</p>
      </div>
    );
  }

  // 結果頁
  if (mode === 'result') {
    const total = practiceQuestions.length;
    const pct = Math.round((correctCount / total) * 100);
    return (
      <div className="space-y-4">
        <div className="text-center py-8">
          <div className="text-5xl mb-3">{pct >= 80 ? '🎉' : pct >= 60 ? '👍' : '💪'}</div>
          <h3 className="text-xl font-bold text-gray-800">練習完成！</h3>
          <p className="text-gray-500 mt-1">答對 {correctCount} / {total} 題（{pct}%）</p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={() => { setMode('list'); setWrongOnly(false); }}
            className="flex-1 py-3 rounded-xl border text-gray-700 font-medium hover:bg-gray-50"
          >
            返回選題
          </button>
          {wrongIds.length > 0 && (
            <button
              onClick={() => { setWrongOnly(true); setMode('list'); }}
              className="flex-1 py-3 rounded-xl bg-red-50 border border-red-200 text-red-700 font-medium hover:bg-red-100"
            >
              ❌ 練習錯題（{wrongIds.length} 題）
            </button>
          )}
        </div>
      </div>
    );
  }

  // 練習頁
  if (mode === 'practice' && currentQ) {
    const options: string[] = Array.isArray(currentQ.options) ? currentQ.options : JSON.parse(currentQ.options || '[]');
    return (
      <div className="space-y-4">
        {/* 進度 */}
        <div className="flex items-center justify-between text-xs text-gray-500">
          <span>{currentIdx + 1} / {practiceQuestions.length}</span>
          {currentQ.sourceLabel && <span className="bg-amber-50 text-amber-700 px-2 py-0.5 rounded border border-amber-200">{currentQ.sourceLabel}</span>}
        </div>
        <div className="w-full bg-gray-100 rounded-full h-1.5">
          <div className="bg-amber-500 h-1.5 rounded-full transition-all" style={{ width: `${((currentIdx + 1) / practiceQuestions.length) * 100}%` }} />
        </div>

        {/* 題幹 */}
        <div className="bg-white rounded-xl border p-4">
          <p className="text-gray-800 font-medium leading-relaxed">{currentQ.question}</p>
        </div>

        {/* 選項 */}
        <div className="space-y-2">
          {options.map((opt: string, idx: number) => {
            let cls = 'w-full text-left px-4 py-3 rounded-xl border text-sm font-medium transition-all ';
            if (!submitted) {
              cls += selectedOption === idx
                ? 'bg-amber-50 border-amber-400 text-amber-800'
                : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50';
            } else {
              if (idx === currentQ.correctIndex) cls += 'bg-green-50 border-green-400 text-green-800';
              else if (idx === selectedOption) cls += 'bg-red-50 border-red-400 text-red-700';
              else cls += 'bg-white border-gray-200 text-gray-400';
            }
            return (
              <button key={idx} className={cls} onClick={() => !submitted && setSelectedOption(idx)} disabled={submitted}>
                <span className="font-bold mr-2">({OPTION_LABELS[idx]})</span>{opt}
                {submitted && idx === currentQ.correctIndex && <span className="ml-2 text-green-600">✓</span>}
                {submitted && idx === selectedOption && idx !== currentQ.correctIndex && <span className="ml-2 text-red-500">✗</span>}
              </button>
            );
          })}
        </div>

        {/* 解析 */}
        {submitted && currentQ.explanation && (
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
            <p className="text-xs text-blue-600 font-medium mb-1">📖 解析</p>
            <p className="text-sm text-blue-800">{currentQ.explanation}</p>
          </div>
        )}

        {/* 按鈕 */}
        {!submitted ? (
          <button
            onClick={handleSubmit}
            disabled={selectedOption === null}
            className="w-full py-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-medium disabled:opacity-40 disabled:cursor-not-allowed"
          >
            確認答案
          </button>
        ) : (
          <div className="space-y-2">
            {/* 出變化題按鈕 */}
            {!variationQ && (
              <button
                onClick={async () => {
                  setVariationLoading(true);
                  setVariationQ(null);
                  setVariationSelected(null);
                  setVariationSubmitted(false);
                  try {
                    const res = await variationMutation.mutateAsync({
                      bookId,
                      excludeQuestionIds: usedSourceIds,
                    });
                    setVariationQ(res);
                    setUsedSourceIds(prev => [...prev, res.sourceQuestionId]);
                  } catch (e: any) {
                    toast.error(e?.message || '生成變化題失敗，請再試一次');
                  } finally {
                    setVariationLoading(false);
                  }
                }}
                disabled={variationLoading}
                className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-medium flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {variationLoading ? <><Loader2 className="w-4 h-4 animate-spin" /> AI 出題中…</> : '🔄 出一道變化題'}
              </button>
            )}
            {/* 變化題 UI */}
            {variationQ && (
              <div className="border-2 border-purple-200 rounded-xl p-4 bg-purple-50 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-purple-700 bg-purple-100 rounded-full px-2.5 py-1">🔄 AI 變化題</span>
                  <span className="text-xs text-gray-400">原題：{variationQ.sourceLabel}</span>
                </div>
                <p className="text-sm font-medium text-gray-800 leading-relaxed">{variationQ.question}</p>
                <div className="space-y-2">
                  {variationQ.options.map((opt, i) => {
                    const isSelected = variationSelected === i;
                    const isCorrect = i === variationQ.correctIndex;
                    let cls = 'w-full text-left px-4 py-2.5 rounded-xl border text-sm font-medium transition-all ';
                    if (!variationSubmitted) {
                      cls += isSelected ? 'bg-purple-100 border-purple-400 text-purple-800' : 'bg-white border-gray-200 text-gray-700 hover:bg-purple-50 hover:border-purple-300';
                    } else {
                      if (isCorrect) cls += 'bg-green-50 border-green-400 text-green-800';
                      else if (isSelected && !isCorrect) cls += 'bg-red-50 border-red-400 text-red-700';
                      else cls += 'bg-white border-gray-200 text-gray-400';
                    }
                    return (
                      <button key={i} className={cls} disabled={variationSubmitted} onClick={() => setVariationSelected(i)}>
                        <span className="font-bold mr-2">({OPTION_LABELS[i]})</span>{opt}
                        {variationSubmitted && isCorrect && <span className="ml-2 text-green-600">✓</span>}
                        {variationSubmitted && isSelected && !isCorrect && <span className="ml-2 text-red-500">✗</span>}
                      </button>
                    );
                  })}
                </div>
                {!variationSubmitted ? (
                  <button
                    onClick={() => setVariationSubmitted(true)}
                    disabled={variationSelected === null}
                    className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-medium disabled:opacity-40"
                  >確認答案</button>
                ) : (
                  <>
                    {variationQ.explanation && (
                      <div className="bg-white border border-purple-200 rounded-xl p-3">
                        <p className="text-xs text-purple-600 font-medium mb-1">📖 解析</p>
                        <p className="text-sm text-gray-700">{variationQ.explanation}</p>
                      </div>
                    )}
                    <div className="flex gap-2">
                      <button
                        onClick={async () => {
                          setVariationLoading(true);
                          setVariationQ(null);
                          setVariationSelected(null);
                          setVariationSubmitted(false);
                          try {
                            const res = await variationMutation.mutateAsync({
                              bookId,
                              excludeQuestionIds: usedSourceIds,
                            });
                            setVariationQ(res);
                            setUsedSourceIds(prev => [...prev, res.sourceQuestionId]);
                          } catch (e: any) {
                            toast.error(e?.message || '生成變化題失敗，請再試一次');
                          } finally {
                            setVariationLoading(false);
                          }
                        }}
                        disabled={variationLoading}
                        className="flex-1 py-2 rounded-xl bg-purple-100 hover:bg-purple-200 text-purple-700 font-medium text-sm flex items-center justify-center gap-1 disabled:opacity-50"
                      >
                        {variationLoading ? <><Loader2 className="w-3 h-3 animate-spin" /> 出題中…</> : '🔄 再出一題'}
                      </button>
                      <button
                        onClick={() => { setVariationQ(null); setVariationSelected(null); setVariationSubmitted(false); }}
                        className="flex-1 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-600 font-medium text-sm"
                      >收起</button>
                    </div>
                  </>
                )}
              </div>
            )}
            <button
              onClick={() => { handleNext(); setVariationQ(null); setVariationSelected(null); setVariationSubmitted(false); }}
              className="w-full py-3 rounded-xl bg-gray-800 hover:bg-gray-900 text-white font-medium"
            >
              {currentIdx < practiceQuestions.length - 1 ? '下一題 →' : '查看結果 🎉'}
            </button>
          </div>
        )}
      </div>
    );
  }

  // 列表頁
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-bold text-gray-800">🔀 活題練習</h3>
        <span className="text-sm text-gray-500">共 {allQuestions.length} 題可用</span>
      </div>
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
        <p className="text-sm text-amber-800 font-medium mb-1">什麼是活題練習？</p>
        <p className="text-xs text-amber-700">選項順序每次隨機打亂，讓你真正理解每個選項的意義，而不是靠位置記憶答案。</p>
      </div>

      {/* 題庫中心（PDF 辨識）區塊 */}
      {linkedSets.length > 0 && (
        <div className="border-2 border-green-200 rounded-xl p-4 bg-green-50 space-y-3">
          <div className="flex items-center gap-2">
            <span className="text-base font-bold text-green-800">📚 題庫中心（PDF 辨識）</span>
            <span className="text-xs bg-green-200 text-green-800 px-2 py-0.5 rounded-full">選項完整正確</span>
          </div>
          <p className="text-xs text-green-700">以下題庫由管理員直接從 PDF 辨識，選項符號（✓、□、■ 等）完整保留，品質更高。</p>
          <div className="space-y-2">
            {linkedSets.map((s: any) => (
              <div key={s.id} className="bg-white border border-green-200 rounded-lg p-3 flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-gray-800">{s.title}</p>
                  <p className="text-xs text-gray-500">{s.subject && `${s.subject} · `}{s.examYear && `${s.examYear}年 · `}{s.questionCount} 題</p>
                </div>
                <button
                  onClick={() => {
                    setSelectedBankSetId(s.id);
                    setBankSource('bank');
                    setBankPracticeMode('list');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-green-600 hover:bg-green-700 text-white text-xs font-medium"
                >
                  開始練習
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 題庫中心練習模式 */}
      {bankSource === 'bank' && selectedBankSetId && bankPracticeMode === 'list' && (
        <div className="border-2 border-green-300 rounded-xl p-4 bg-white space-y-3">
          <div className="flex items-center gap-2">
            <button onClick={() => { setBankSource('legacy'); setSelectedBankSetId(null); }} className="text-xs text-gray-400 hover:text-gray-600">← 返回</button>
            <span className="text-sm font-bold text-green-800">📚 題庫中心練習</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {([10, 20, 30] as const).map(n => (
              <button key={n} onClick={() => setBankPracticeCount(n)}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                  bankPracticeCount === n ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-green-50'
                }`}>{n} 題</button>
            ))}
            <button onClick={() => setBankPracticeCount('all')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                bankPracticeCount === 'all' ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-green-50'
              }`}>全部</button>
          </div>
          <button
            onClick={async () => {
              try {
                const limit = typeof bankPracticeCount === 'number' ? bankPracticeCount : 999;
                const res = await bankQsQuery.refetch();
                if (res.data && res.data.length > 0) {
                  setBankPracticeQs(res.data);
                  setBankPracticeIdx(0);
                  setBankPracticeSelected(null);
                  setBankPracticeSubmitted(false);
                  setBankPracticeCorrect(0);
                  setBankVariationQ(null);
                  setBankPracticeMode('practice');
                } else {
                  toast.error('此題庫暫無已審核的題目');
                }
              } catch (e: any) { toast.error(e.message); }
            }}
            className="w-full py-3 rounded-xl bg-green-600 hover:bg-green-700 text-white font-semibold"
          >
            📚 開始題庫練習
          </button>
        </div>
      )}

      {/* 題庫中心練習頁 */}
      {bankSource === 'bank' && bankPracticeMode === 'practice' && bankPracticeQs[bankPracticeIdx] && (() => {
        const bq = bankPracticeQs[bankPracticeIdx];
        const LABELS = ['A', 'B', 'C', 'D'];
        return (
          <div className="border-2 border-green-200 rounded-xl p-4 space-y-4 bg-white">
            <div className="flex items-center justify-between text-xs text-gray-500">
              <span>{bankPracticeIdx + 1} / {bankPracticeQs.length}</span>
              {bq.sourceLabel && <span className="bg-green-50 text-green-700 px-2 py-0.5 rounded border border-green-200">{bq.sourceLabel}</span>}
            </div>
            <div className="w-full bg-gray-100 rounded-full h-1.5">
              <div className="bg-green-500 h-1.5 rounded-full transition-all" style={{ width: `${((bankPracticeIdx + 1) / bankPracticeQs.length) * 100}%` }} />
            </div>
            <div className="bg-white rounded-xl border p-4">
              <p className="text-gray-800 font-medium leading-relaxed">{bq.question}</p>
            </div>
            <div className="space-y-2">
              {bq.shuffledOptions.map((opt: string, i: number) => {
                let cls = 'w-full text-left px-4 py-3 rounded-xl border text-sm font-medium transition-all ';
                if (!bankPracticeSubmitted) {
                  cls += bankPracticeSelected === i ? 'bg-green-50 border-green-400 text-green-800' : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50';
                } else {
                  if (i === bq.shuffledCorrectIndex) cls += 'bg-green-50 border-green-400 text-green-800';
                  else if (i === bankPracticeSelected) cls += 'bg-red-50 border-red-400 text-red-700';
                  else cls += 'bg-white border-gray-200 text-gray-400';
                }
                return (
                  <button key={i} className={cls} onClick={() => !bankPracticeSubmitted && setBankPracticeSelected(i)} disabled={bankPracticeSubmitted}>
                    <span className="font-bold mr-2">({LABELS[i]})</span>{opt}
                    {bankPracticeSubmitted && i === bq.shuffledCorrectIndex && <span className="ml-2 text-green-600">✓</span>}
                    {bankPracticeSubmitted && i === bankPracticeSelected && i !== bq.shuffledCorrectIndex && <span className="ml-2 text-red-500">✗</span>}
                  </button>
                );
              })}
            </div>
            {bankPracticeSubmitted && bq.explanation && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
                <p className="text-xs text-blue-600 font-medium mb-1">📖 解析</p>
                <p className="text-sm text-blue-800">{bq.explanation}</p>
              </div>
            )}
            {!bankPracticeSubmitted ? (
              <button onClick={() => {
                if (bankPracticeSelected === null) return;
                const isCorrect = bankPracticeSelected === bq.shuffledCorrectIndex;
                if (isCorrect) setBankPracticeCorrect(c => c + 1);
                bankAnswerMutation.mutate({ questionId: bq.id, shuffledOptions: bq.shuffledOptions, shuffledCorrectIndex: bq.shuffledCorrectIndex, userAnswer: bankPracticeSelected });
                setBankPracticeSubmitted(true);
              }} disabled={bankPracticeSelected === null}
                className="w-full py-3 rounded-xl bg-green-600 hover:bg-green-700 text-white font-medium disabled:opacity-40">
                確認答案
              </button>
            ) : (
              <div className="space-y-2">
                {/* 出變化題 */}
                {!bankVariationQ && (
                  <button onClick={async () => {
                    setBankVariationLoading(true);
                    try {
                      const res = await bankVariationMutation.mutateAsync({ questionId: bq.id });
                      setBankVariationQ(res);
                      setBankVariationSelected(null);
                      setBankVariationSubmitted(false);
                    } catch (e: any) { toast.error(e.message || '生成失敗'); }
                    finally { setBankVariationLoading(false); }
                  }} disabled={bankVariationLoading}
                    className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-medium flex items-center justify-center gap-2 disabled:opacity-50">
                    {bankVariationLoading ? <><Loader2 className="w-4 h-4 animate-spin" /> AI 出題中…</> : '🔄 出一道變化題'}
                  </button>
                )}
                {/* 變化題 UI */}
                {bankVariationQ && (
                  <div className="border-2 border-purple-200 rounded-xl p-4 bg-purple-50 space-y-3">
                    <span className="text-xs font-semibold text-purple-700 bg-purple-100 rounded-full px-2.5 py-1">🔄 AI 變化題</span>
                    <p className="text-sm font-medium text-gray-800 leading-relaxed">{bankVariationQ.question}</p>
                    <div className="space-y-2">
                      {bankVariationQ.options.map((opt: string, i: number) => {
                        const isSelected = bankVariationSelected === i;
                        const isCorrect = i === bankVariationQ.correctIndex;
                        let cls = 'w-full text-left px-4 py-2.5 rounded-xl border text-sm font-medium transition-all ';
                        if (!bankVariationSubmitted) {
                          cls += isSelected ? 'bg-purple-100 border-purple-400 text-purple-800' : 'bg-white border-gray-200 text-gray-700 hover:bg-purple-50';
                        } else {
                          if (isCorrect) cls += 'bg-green-50 border-green-400 text-green-800';
                          else if (isSelected && !isCorrect) cls += 'bg-red-50 border-red-400 text-red-700';
                          else cls += 'bg-white border-gray-200 text-gray-400';
                        }
                        return (
                          <button key={i} className={cls} disabled={bankVariationSubmitted} onClick={() => setBankVariationSelected(i)}>
                            <span className="font-bold mr-2">({LABELS[i]})</span>{opt}
                            {bankVariationSubmitted && isCorrect && <span className="ml-2 text-green-600">✓</span>}
                            {bankVariationSubmitted && isSelected && !isCorrect && <span className="ml-2 text-red-500">✗</span>}
                          </button>
                        );
                      })}
                    </div>
                    {!bankVariationSubmitted ? (
                      <button onClick={() => setBankVariationSubmitted(true)} disabled={bankVariationSelected === null}
                        className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-medium disabled:opacity-40">確認答案</button>
                    ) : (
                      <>
                        {bankVariationQ.explanation && (
                          <div className="bg-white border border-purple-200 rounded-xl p-3">
                            <p className="text-xs text-purple-600 font-medium mb-1">📖 解析</p>
                            <p className="text-sm text-gray-700">{bankVariationQ.explanation}</p>
                          </div>
                        )}
                        <div className="flex gap-2">
                          <button onClick={async () => {
                            setBankVariationLoading(true);
                            try {
                              const res = await bankVariationMutation.mutateAsync({ questionId: bq.id });
                              setBankVariationQ(res); setBankVariationSelected(null); setBankVariationSubmitted(false);
                            } catch (e: any) { toast.error(e.message); }
                            finally { setBankVariationLoading(false); }
                          }} disabled={bankVariationLoading}
                            className="flex-1 py-2 rounded-xl bg-purple-100 hover:bg-purple-200 text-purple-700 font-medium text-sm flex items-center justify-center gap-1">
                            {bankVariationLoading ? <><Loader2 className="w-3 h-3 animate-spin" /> 出題中…</> : '🔄 再出一題'}
                          </button>
                          <button onClick={() => { setBankVariationQ(null); setBankVariationSelected(null); setBankVariationSubmitted(false); }}
                            className="flex-1 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-600 font-medium text-sm">收起</button>
                        </div>
                      </>
                    )}
                  </div>
                )}
                <button onClick={() => {
                  setBankVariationQ(null); setBankVariationSelected(null); setBankVariationSubmitted(false);
                  if (bankPracticeIdx < bankPracticeQs.length - 1) {
                    setBankPracticeIdx(i => i + 1); setBankPracticeSelected(null); setBankPracticeSubmitted(false);
                  } else {
                    setBankPracticeMode('result');
                  }
                }} className="w-full py-3 rounded-xl bg-gray-800 hover:bg-gray-900 text-white font-medium">
                  {bankPracticeIdx < bankPracticeQs.length - 1 ? '下一題 →' : '查看結果 🎉'}
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {/* 題庫中心結果頁 */}
      {bankSource === 'bank' && bankPracticeMode === 'result' && (
        <div className="border-2 border-green-200 rounded-xl p-6 bg-white space-y-4 text-center">
          <div className="text-5xl mb-2">{bankPracticeCorrect / bankPracticeQs.length >= 0.8 ? '🎉' : bankPracticeCorrect / bankPracticeQs.length >= 0.6 ? '👍' : '💪'}</div>
          <h3 className="text-xl font-bold text-gray-800">練習完成！</h3>
          <p className="text-gray-500">答對 {bankPracticeCorrect} / {bankPracticeQs.length} 題（{Math.round(bankPracticeCorrect / bankPracticeQs.length * 100)}%）</p>
          <button onClick={() => { setBankPracticeMode('list'); setBankPracticeQs([]); setBankPracticeIdx(0); setBankPracticeCorrect(0); }}
            className="w-full py-3 rounded-xl bg-green-600 hover:bg-green-700 text-white font-medium">
            返回選題
          </button>
        </div>
      )}

      {wrongIds.length > 0 && (
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl p-3">
          <span className="text-red-600 text-sm">❌ 錯題本：{wrongIds.length} 題</span>
          <button
            onClick={() => { setWrongOnly(true); startPractice(); }}
            className="ml-auto text-xs text-red-600 border border-red-300 rounded px-2 py-1 hover:bg-red-100"
          >
            只練錯題
          </button>
          <button
            onClick={() => setWrongIds([])}
            className="text-xs text-gray-400 border border-gray-200 rounded px-2 py-1 hover:bg-gray-50"
          >
            清除
          </button>
        </div>
      )}
      <div className="bg-white border rounded-xl p-4 space-y-3">
        <p className="text-sm font-medium text-gray-700">每次練習題數</p>
        <div className="flex flex-wrap gap-2">
          {([10, 20, 30] as const).map(n => (
            <button
              key={n}
              onClick={() => setPracticeCount(n)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                practiceCount === n ? 'bg-amber-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-amber-50'
              }`}
            >{n} 題</button>
          ))}
          <button
            onClick={() => setPracticeCount('all')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              practiceCount === 'all' ? 'bg-amber-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-amber-50'
            }`}
          >全部</button>
        </div>
      </div>
      <button
        onClick={() => { setWrongOnly(false); startPractice(); }}
        className="w-full py-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-base shadow-sm"
      >
        🔀 開始活題練習
      </button>
    </div>
  );
}

// ===== 書本詳情頁（章節列表 + 進度儀表板） =====
